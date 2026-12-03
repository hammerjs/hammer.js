import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { rolldown } from 'rolldown';
import { beforeAll, describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');
const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
    version: string;
    type: string;
    main: string;
    types: string;
    exports: Record<string, unknown>;
    files: string[];
    engines?: Record<string, string>;
    jsdelivr: string;
    unpkg: string;
    sideEffects: string[];
};

function newestSourceMtimeMs(dir: string): number {
    let newest = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            newest = Math.max(newest, newestSourceMtimeMs(full));
        } else if (entry.name.endsWith('.ts')) {
            newest = Math.max(newest, statSync(full).mtimeMs);
        }
    }
    return newest;
}

describe('Package metadata, ESM/SSR safety, global IIFE sandboxes, and tree-shaking', () => {
    beforeAll(() => {
        const newestSrc = newestSourceMtimeMs(srcDir);
        const buildOutputs = ['index.js', 'index.d.ts', 'hammer.global.js', 'hammer.global.min.js', 'hammer.global.d.ts'];
        for (const file of buildOutputs) {
            const fullPath = path.join(distDir, file);
            const mtime = statSync(fullPath).mtimeMs;
            if (mtime + 1000 < newestSrc) {
                throw new Error(`Stale build artifact dist/${file}: run "npm run dist" before running package tests.`);
            }
        }
    });
    it('declares pure ESM exports, types, opt-in global entry, and sideEffects in package.json', () => {
        expect(pkg.type).toBe('module');
        expect(pkg.main).toBe('./dist/index.js');
        expect(pkg.types).toBe('./dist/index.d.ts');
        expect(pkg.exports['.']).toEqual({
            types: './dist/index.d.ts',
            default: './dist/index.js',
        });
        expect(pkg.exports['./global']).toEqual({
            types: './dist/hammer.global.d.ts',
            default: './dist/hammer.global.js',
        });
        expect(pkg.files).toEqual(['CHANGELOG.md', 'MIGRATION.md', 'dist/']);
        expect(pkg.engines).toBeUndefined();
        expect(pkg.jsdelivr).toBe('dist/hammer.global.min.js');
        expect(pkg.unpkg).toBe('dist/hammer.global.min.js');
        expect(pkg.sideEffects).toEqual([
            './dist/hammer.global.js',
            './dist/hammer.global.min.js',
        ]);
    });

    it('emits all dist/ artifacts with sourcesContent sourcemaps and deterministic license banners', () => {
        const requiredDistFiles = [
            'index.js',
            'index.js.map',
            'index.d.ts',
            'hammer.global.js',
            'hammer.global.js.map',
            'hammer.global.min.js',
            'hammer.global.min.js.map',
            'hammer.global.d.ts',
        ];
        for (const file of requiredDistFiles) {
            expect(statSync(path.join(distDir, file)).size).toBeGreaterThan(0);
        }

        for (const mapFile of ['index.js.map', 'hammer.global.js.map', 'hammer.global.min.js.map']) {
            const map = JSON.parse(readFileSync(path.join(distDir, mapFile), 'utf8')) as {
                sources?: string[];
                sourcesContent?: string[];
            };
            expect(Array.isArray(map.sources) && map.sources.length > 0).toBe(true);
            expect(map.sourcesContent?.length).toBe(map.sources?.length);
        }

        const globalCode = readFileSync(path.join(distDir, 'hammer.global.js'), 'utf8');
        const globalMinCode = readFileSync(path.join(distDir, 'hammer.global.min.js'), 'utf8');
        for (const code of [globalCode, globalMinCode]) {
            expect(code.startsWith(`/*! Hammer.JS - v${pkg.version}\n`)).toBe(true);
            expect(/ - \d{4}-\d{2}-\d{2}/.test(code.slice(0, 200))).toBe(false);
        }
        const dtsCode = readFileSync(path.join(distDir, 'index.d.ts'), 'utf8');
        for (const internalName of ['session', 'stopped', 'evalOrder', 'handlePointer', 'emitFrame', 'invalidateEvalOrder', 'detachLinks', 'requireFail', 'simultaneous', 'isPending', 'owner', 'currentState']) {
            expect(new RegExp(`\\b${internalName}\\s*[:(]`).test(dtsCode)).toBe(false);
        }
    });

    it('loads dist/index.js cleanly in Node SSR (ESM import and Node 22+ require) without polluting globalThis.Hammer', async () => {
        const esmMod = await import('../../dist/index.js');
        const req = createRequire(import.meta.url);
        const cjsMod = req('hammerjs') as typeof esmMod;
        expect(typeof cjsMod.Hammer).toBe('function');
        expect(cjsMod.default).toBe(cjsMod.Hammer);
        expect(cjsMod.VERSION).toBe(pkg.version);
        expect(new Set(Object.keys(cjsMod).filter((k) => k !== '__esModule'))).toEqual(new Set(Object.keys(esmMod)));
        const hammerRecord = esmMod.Hammer as unknown as Record<string, unknown>;

        expect('Hammer' in globalThis).toBe(false);
        expect(typeof esmMod.default).toBe('function');
        expect(esmMod.default).toBe(esmMod.Hammer);
        expect(esmMod.VERSION).toBe(pkg.version);

        // ESM Hammer is a lean factory without a static namespace
        expect(hammerRecord.VERSION).toBeUndefined();
        expect(hammerRecord.Manager).toBeUndefined();
        expect(hammerRecord.Pan).toBeUndefined();

        const expectedNamedExports = [
            'default',
            'Hammer',
            'VERSION',
            'Manager',
            'defaultPointerFilter',
            'Recognizer',
            'SimpleRecognizer',
            'Tap',
            'Pan',
            'Swipe',
            'Pinch',
            'QuickScale',
            'Rotate',
            'Press',
        ];
        expect(new Set(Object.keys(esmMod))).toEqual(new Set(expectedNamedExports));

        for (const removed of [
            'GestureSession',
            'PointerTracker',
            'VelocityTracker',
            'TouchAction',
            'DIRECTION_ALL',
            'INPUT_START',
            'STATE_POSSIBLE',
        ]) {
            expect(removed in esmMod).toBe(false);
        }

        expect(() => (esmMod.Recognizer as unknown as () => unknown)()).toThrow(TypeError);

        const pkgMod = await import('hammerjs');
        expect(pkgMod.default).toBe(esmMod.default);
    });

    it('exposes window.Hammer in global IIFE bundles and stays safe in headless globals', () => {
        const globalCode = readFileSync(path.join(distDir, 'hammer.global.js'), 'utf8');
        const globalMinCode = readFileSync(path.join(distDir, 'hammer.global.min.js'), 'utf8');

        for (const [label, code] of [
            ['dist/hammer.global.js', globalCode],
            ['dist/hammer.global.min.js', globalMinCode],
        ] as const) {
            // Browser window
            const winSandbox: Record<string, unknown> = { console };
            winSandbox.window = winSandbox;
            vm.runInNewContext(code, winSandbox, { filename: label });
            const winHammer = winSandbox.Hammer as Record<string, unknown>;
            expect(typeof winHammer).toBe('function');
            expect(winHammer.VERSION).toBe(pkg.version);
            for (const key of [
                'Manager',
                'defaultPointerFilter',
                'Recognizer',
                'SimpleRecognizer',
                'Pan',
                'Pinch',
                'Press',
                'QuickScale',
                'Rotate',
                'Swipe',
                'Tap',
            ]) {
                expect(typeof winHammer[key]).toBe('function');
            }
            const GlobalRecognizer = winHammer.Recognizer as { prototype: Record<string, unknown> };
            const GlobalSimple = winHammer.SimpleRecognizer as new () => Record<string, unknown>;
            for (const hook of ['emitEvent', 'completeAsync']) {
                expect(typeof GlobalRecognizer.prototype[hook]).toBe('function');
            }
            expect(new GlobalSimple().minPointers).toBe(1);

            // SSR / headless context without window
            expect(() => vm.runInNewContext(code, { console }, { filename: label })).not.toThrow();
        }
    });

    it('tree-shakes unused recognizers when bundling only { Manager, Pan } with Rolldown', async () => {
        const virtualEntry = '\0treeshake-entry.js';
        const distIndexPath = path.join(distDir, 'index.js');
        const bundle = await rolldown({
            input: virtualEntry,
            platform: 'browser',
            plugins: [{
                name: 'virtual-entry',
                resolveId(id) {
                    if (id === virtualEntry) {
                        return virtualEntry;
                    }
                    if (id === 'hammerjs') {
                        return distIndexPath;
                    }
                    return null;
                },
                load(id) {
                    if (id === virtualEntry) {
                        return `
                            import { Manager, Pan } from 'hammerjs';
                            export function attach(el) {
                                const mc = new Manager(el, { recognizers: [new Pan({ direction: 'horizontal' })] });
                                mc.on('pan', console.log);
                                return mc;
                            }
                        `;
                    }
                    return null;
                },
            }],
        });

        try {
            const { output } = await bundle.generate({ format: 'es', minify: true });
            const shakenCode = output[0].code;
            const globalMinCode = readFileSync(path.join(distDir, 'hammer.global.min.js'), 'utf8');

            expect(shakenCode.includes('panstart') || shakenCode.includes('pan')).toBe(true);
            for (const forbidden of ['"pinch"', "'pinch'", 'quickscale', 'rotate', 'doubletap', 'pressup', 'posThreshold', 'swipe']) {
                expect(shakenCode.includes(forbidden)).toBe(false);
            }
            const globalMinBuf = Buffer.from(globalMinCode);
            const shakenBuf = Buffer.from(shakenCode);
            const globalMinBrotli = brotliCompressSync(globalMinBuf).length;
            const shakenBrotli = brotliCompressSync(shakenBuf).length;
            const dtsBuf = readFileSync(path.join(distDir, 'index.d.ts'));
            const dtsBrotli = brotliCompressSync(dtsBuf).length;

            const esmBuf = readFileSync(distIndexPath);
            const esmGzip = gzipSync(esmBuf).length;
            const esmBrotli = brotliCompressSync(esmBuf).length;
            const globalMinGzip = gzipSync(globalMinBuf).length;

            // Bundle-size budgets
            expect(esmBuf.length).toBeLessThanOrEqual(62_000);
            expect(esmGzip).toBeLessThanOrEqual(16_500);
            expect(esmBrotli).toBeLessThanOrEqual(14_500);
            expect(globalMinBuf.length).toBeLessThanOrEqual(30_500);
            expect(globalMinGzip).toBeLessThanOrEqual(9_200);
            expect(globalMinBrotli).toBeLessThanOrEqual(8_500);
            expect(dtsBuf.length).toBeLessThanOrEqual(28_000);
            expect(dtsBrotli).toBeLessThanOrEqual(6_000);
            expect(gzipSync(shakenBuf).length).toBeLessThan(globalMinGzip);
            expect(shakenBrotli).toBeLessThan(globalMinBrotli * 0.92);
        } finally {
            await bundle.close();
        }
    });

    it('keeps dist/hammer.global.d.ts static keys in sync with runtime window.Hammer', () => {
        const globalDts = readFileSync(path.join(distDir, 'hammer.global.d.ts'), 'utf8');
        const globalCode = readFileSync(path.join(distDir, 'hammer.global.js'), 'utf8');
        const winSandbox: Record<string, unknown> = { console };
        winSandbox.window = winSandbox;
        vm.runInNewContext(globalCode, winSandbox, { filename: 'hammer.global.js' });
        const winHammer = winSandbox.Hammer as Record<string, unknown>;
        const globalKeys = Object.getOwnPropertyNames(winHammer)
            .filter((k) => k !== 'length' && k !== 'name' && k !== 'prototype')
            .sort();
        const dtsGlobalKeys = Array.from(globalDts.matchAll(/^\s+readonly\s+(\w+):/gm), (m) => m[1]).sort();
        expect(globalKeys).toEqual(dtsGlobalKeys);
    });

    it('typechecks external TypeScript consumers against dist/index.d.ts and dist/hammer.global.d.ts', () => {
        const tscBin = path.join(rootDir, 'node_modules', '.bin', 'tsc');
        const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'hammerjs-dts-'));
        try {
            mkdirSync(path.join(tmpDir, 'node_modules'), { recursive: true });
            symlinkSync(rootDir, path.join(tmpDir, 'node_modules', 'hammerjs'), 'dir');
            writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ type: 'module' }));
            writeFileSync(
                path.join(tmpDir, 'esm.ts'),
                [
                    "import Hammer, { defaultPointerFilter, SimpleRecognizer, Manager, Pan, Pinch, Press, QuickScale, Rotate, Swipe, Tap, VERSION, type EnableOption, type ManagerOptions, type PointerFilter, type RecognizerMap, type SimpleRecognizerOptions, type CardinalDirection, type DirectionOption, type GestureDirection, type GesturePhase, type PanOptions, type PinchEvent, type QuickScaleEvent, type QuickScaleOptions, type GestureFrame, type RecognizerEvent, type RecognizerEventListener, type RecognizerState, type RotateEvent, type TapEvent, type TouchAction } from 'hammerjs';",
                    '',
                    'interface CustomOptions extends SimpleRecognizerOptions {',
                    '    threshold?: number;',
                    '}',
                    '',
                    'class CustomRecognizer extends SimpleRecognizer<CustomOptions> {',
                    '    static override readonly defaults: Readonly<CustomOptions> = { event: "custom", pointers: 1, threshold: 5 };',
                    '    override getTouchAction(): readonly string[] {',
                    '        return ["none"] as const;',
                    '    }',
                    '    protected override test(frame: GestureFrame): boolean {',
                    '        return super.test(frame) && (this.isActive() || frame.distance > (this.options.threshold ?? 0));',
                    '    }',
                    '    protected override emit(frame: GestureFrame): void {',
                    '        super.emit(frame, { customMetric: frame.distance });',
                    '    }',
                    '}',
                    '',
                    'export function setup(el: HTMLElement): Hammer {',
                    '    const mc: Hammer = new Hammer(el);',
                    '    const pan: Pan | null = mc.get("pan");',
                    '    const qs: QuickScale | null = mc.get("quickscale");',
                    '    qs?.set({ enable: true, sensitivity: 200 });',
                    '    pan?.set({ direction: "horizontal", threshold: 5 });',
                    '    const resolvedThreshold: number = pan ? pan.options.threshold : Pan.defaults.threshold;',
                    '    const activeNow: boolean = pan ? pan.isActive() : false;',
                    '    const card: CardinalDirection = "left";',
                    '    const dirs: DirectionOption = [card, "right"];',
                    '    pan?.set({ direction: dirs });',
                    '    // @ts-expect-error "none" is not a valid DirectionOption',
                    '    pan?.set({ direction: "none" });',
                    '    const action: TouchAction = "pan-y";',
                    '    mc.set({ touchAction: action, pointerCapture: true });',
                    '    const captureEnabled: boolean = mc.options.pointerCapture;',
                    '    void captureEnabled;',
                    '    // @ts-expect-error Manager.element is read-only',
                    '    mc.element = el;',
                    '    // @ts-expect-error Manager.touchAction is read-only',
                    '    mc.touchAction = "none";',
                    '    // @ts-expect-error Manager.recognizers is readonly',
                    '    mc.recognizers.push(new Pan());',
                    '    // @ts-expect-error Manager.options is read-only',
                    '    mc.options.domEvents = true;',
                    '    // @ts-expect-error Recognizer.options is read-only',
                    '    if (pan) pan.options.threshold = 5;',
                    '    // @ts-expect-error Recognizer.state is read-only',
                    '    if (pan) pan.state = "failed";',
                    '    // @ts-expect-error Recognizer.manager is read-only',
                    '    if (pan) pan.manager = null;',
                    '    // @ts-expect-error Manager.stop() takes no arguments',
                    '    mc.stop(true);',
                    '    mc.stop();',
                    '    // @ts-expect-error static defaults are readonly',
                    '    Pan.defaults.threshold = 5;',
                    '    const state: RecognizerState | undefined = pan?.state;',
                    '    const mapPan: RecognizerMap["pan"] | null = pan;',
                    '    void [resolvedThreshold, activeNow, state, mapPan];',
                    '    mc.get("swipe")?.set({ direction: "all" });',
                    '    mc.get("tap")?.set({ taps: 2 });',
                    '    // @ts-expect-error taps is not a valid PanOptions property',
                    '    mc.get("pan")?.set({ taps: 2 });',
                    '    // @ts-expect-error typo in PanOptions must be caught at compile time',
                    '    new Pan({ thresold: 5 });',
                    '    const enableCheck: EnableOption = (rec) => rec.options.event === "pan";',
                    '    const panEnable: EnableOption<Pan> = (rec) => rec.options.direction === "all" && rec.options.threshold > 0;',
                    '    const panInline = new Pan({ enable: (rec) => rec.options.direction === "all" });',
                    '    const panOpts: PanOptions = { direction: "all", threshold: 5, enable: panEnable };',
                    '    const panGenericEnable = new Pan({ enable: enableCheck });',
                    '    const qsOpts: QuickScaleOptions = { sensitivity: 150, threshold: 10 };',
                    '    const filter: PointerFilter = (ev) => defaultPointerFilter(ev) && ev.pointerType !== "mouse";',
                    '    const readonlyRecs = [new Pan(panOpts), panInline, panGenericEnable, new Swipe({ direction: "vertical" }), new Pinch(), new QuickScale(qsOpts), new Rotate(), new Press(), new Tap(), new CustomRecognizer()] as const;',
                    '    const custom = new Manager(el, {',
                    '        pointerFilter: filter,',
                    '        cssProps: { userSelect: "none" },',
                    '        recognizers: readonlyRecs,',
                    '    });',
                    '    custom.set({ pointerFilter: defaultPointerFilter });',
                    '    // @ts-expect-error pointerFilter defaults to defaultPointerFilter and does not accept null',
                    '    custom.set({ pointerFilter: null });',
                    '    // @ts-expect-error pointerTypes was replaced by pointerFilter',
                    '    custom.set({ pointerTypes: ["touch"] });',
                    '    const lookedUpCustom: CustomRecognizer | null = custom.get<CustomRecognizer>("custom");',
                    '    void lookedUpCustom;',
                    '    const chained: Manager = custom.add(new Pan()).add(new Tap());',
                    '    void chained;',
                    '    const onPan: RecognizerEventListener = (ev: RecognizerEvent) => {',
                    '        const phase: GesturePhase = ev.phase;',
                    '        const dir: GestureDirection = ev.direction;',
                    '        const spd: number = ev.speed;',
                    '        const pressure: number | undefined = ev.pointers[0]?.pressure;',
                    '        // @ts-expect-error scale is only present on PinchEvent / QuickScaleEvent',
                    '        void ev.scale;',
                    '        // @ts-expect-error offsetDirection was removed from RecognizerEvent',
                    '        void ev.offsetDirection;',
                    '        custom.emit("pan", ev);',
                    '        custom.emit("custom", ev);',
                    '        custom.emit<PinchEvent>("custompinch", { ...ev, scale: 1.5 });',
                    '        // @ts-expect-error emitting tap requires TapEvent with tapCount',
                    '        custom.emit("tap", ev);',
                    '        // @ts-expect-error emitting pinch requires PinchEvent with scale',
                    '        custom.emit("pinch", ev);',
                    '        // @ts-expect-error emitting quickscale requires QuickScaleEvent with scale',
                    '        custom.emit("quickscale", ev);',
                    '        custom.emit("tap", { ...ev, tapCount: 1 });',
                    '        void [phase, dir, spd, pressure];',
                    '    };',
                    '    custom.on("pan", onPan, { once: true });',
                    '    custom.on("presscancel", (ev) => void ev.phase);',
                    '    custom.on("doubletap", (ev) => {',
                    '        const t: TapEvent = ev;',
                    '        const count: number = t.tapCount;',
                    '        // @ts-expect-error scale is not on TapEvent',
                    '        void t.scale;',
                    '        void count;',
                    '    });',
                    '    custom.on("pinchmove", (ev) => {',
                    '        const p: PinchEvent = ev;',
                    '        const scale: number = p.scale;',
                    '        // @ts-expect-error rotation is not on PinchEvent',
                    '        void p.rotation;',
                    '        void scale;',
                    '    });',
                    '    custom.on("quickscalemove", (ev) => {',
                    '        const q: QuickScaleEvent = ev;',
                    '        const scale: number = q.scale;',
                    '        // @ts-expect-error rotation is not on QuickScaleEvent',
                    '        void q.rotation;',
                    '        void scale;',
                    '    });',
                    '    custom.on("rotatemove", (ev) => {',
                    '        const r: RotateEvent = ev;',
                    '        const rot: number = r.rotation;',
                    '        void rot;',
                    '    });',
                    '    // @ts-expect-error mismatched payload type on built-in event name must be rejected',
                    '    custom.on("tap", (ev: PinchEvent) => void ev.scale);',
                    '    // @ts-expect-error mismatched payload type on off() must be rejected',
                    '    custom.off("tap", (ev: PinchEvent) => void ev.scale);',
                    '    custom.on<PinchEvent>("custompinch", (ev) => void ev.scale);',
                    '    // @ts-expect-error protected minPointers is inaccessible outside subclasses',
                    '    void pan?.minPointers;',
                    '    // @ts-expect-error protected emitEvent is inaccessible outside subclasses',
                    '    void pan?.emitEvent;',
                    '    // @ts-expect-error protected process is inaccessible outside subclasses',
                    '    void pan?.process;',
                    '    // @ts-expect-error protected emit is inaccessible outside subclasses',
                    '    void pan?.emit;',
                    '    // @ts-expect-error protected test is inaccessible outside subclasses',
                    '    void pan?.test;',
                    '    // @ts-expect-error private members are inaccessible outside Manager',
                    '    void mc.session;',
                    '    // @ts-expect-error private members are inaccessible outside Manager',
                    '    void mc.pointers;',
                    '    // @ts-expect-error @internal members are stripped from published .d.ts',
                    '    void pan?.requireFail;',
                    '    // @ts-expect-error recognizers is not accepted by Manager.set()',
                    '    custom.set({ recognizers: [] });',
                    '    const mgrOpts: ManagerOptions = { touchAction: "none", recognizers: [] };',
                    '    // @ts-expect-error ManagerOptions variable with recognizers must be rejected by Manager.set()',
                    '    custom.set(mgrOpts);',
                    '    // @ts-expect-error default ESM import must not pollute global window.Hammer',
                    '    void window.Hammer;',
                    '    const isHammer: boolean = mc instanceof Hammer && mc instanceof Manager;',
                    '    void isHammer;',
                    '    custom.destroy();',
                    '    void VERSION;',
                    '    return mc;',
                    '}',
                    '',
                ].join('\n'),
            );
            writeFileSync(
                path.join(tmpDir, 'augment.ts'),
                [
                    "import { Manager, SimpleRecognizer, type GestureDomEvent, type GestureFrame, type RecognizerEvent, type SimpleRecognizerOptions } from 'hammerjs';",
                    '',
                    'interface DragDistanceOptions extends SimpleRecognizerOptions<DragDistance> {',
                    '    threshold?: number;',
                    '}',
                    'interface DragDistanceEvent extends RecognizerEvent {',
                    '    readonly ratio: number;',
                    '}',
                    'class DragDistance extends SimpleRecognizer<Required<DragDistanceOptions>> {',
                    '    static override readonly defaults: Readonly<Required<Omit<DragDistanceOptions, "enable">>> = { event: "dragdist", pointers: 1, threshold: 24 };',
                    '    protected override test(frame: GestureFrame): boolean {',
                    '        return super.test(frame) && (this.isActive() || frame.distance > this.options.threshold);',
                    '    }',
                    '}',
                    "declare module 'hammerjs' {",
                    '    interface RecognizerEventMap {',
                    '        dragdistmove: DragDistanceEvent;',
                    '    }',
                    '    interface RecognizerMap {',
                    '        dragdist: DragDistance;',
                    '    }',
                    '}',
                    'export function setupAugmented(el: HTMLElement): void {',
                    '    const mc = new Manager(el, { domEvents: true, recognizers: [new DragDistance({ threshold: 32 })] });',
                    '    const rec: DragDistance | null = mc.get("dragdist");',
                    '    mc.on("dragdistmove", (ev) => {',
                    '        const ratio: number = ev.ratio;',
                    '        mc.emit("dragdistmove", ev);',
                    '        void [ratio, rec?.options.threshold];',
                    '    });',
                    '    el.addEventListener("dragdistmove", (domEv) => {',
                    '        const { gesture } = domEv as GestureDomEvent<DragDistanceEvent>;',
                    '        void gesture.ratio;',
                    '    });',
                    '}',
                    '',
                ].join('\n'),
            );
            writeFileSync(
                path.join(tmpDir, 'global-entry.ts'),
                [
                    "import 'hammerjs/global';",
                    '',
                    'export function setupGlobal(el: HTMLElement): string {',
                    '    const mc = new window.Hammer(el);',
                    '    const custom = new Hammer.Manager(el, { recognizers: [new Hammer.Pan({ direction: "horizontal" })] });',
                    '    custom.destroy();',
                    '    mc.on("tap", (ev) => void [ev.type, ev.tapCount]);',
                    '    mc.on("pan", (ev) => void [ev.phase, ev.direction, ev.speed]);',
                    '    // @ts-expect-error HammerGlobal static properties are readonly',
                    '    window.Hammer.VERSION = "0.0.0";',
                    '    return Hammer.VERSION;',
                    '}',
                    '',
                ].join('\n'),
            );

            for (const [moduleKind, resolution] of [
                ['NodeNext', 'NodeNext'],
                ['ESNext', 'Bundler'],
            ] as const) {
                for (const file of ['esm.ts', 'augment.ts', 'global-entry.ts']) {
                    const tsconfigPath = path.join(tmpDir, `tsconfig-${resolution}-${file}.json`);
                    writeFileSync(
                        tsconfigPath,
                        JSON.stringify({
                            compilerOptions: {
                                target: 'ES2022',
                                module: moduleKind,
                                moduleResolution: resolution,
                                lib: ['ES2022', 'DOM', 'DOM.Iterable'],
                                strict: true,
                                noEmit: true,
                            },
                            files: [path.join(tmpDir, file)],
                        }),
                    );
                    expect(() => execFileSync(tscBin, ['-p', tsconfigPath], { encoding: 'utf8' })).not.toThrow();
                }
            }
        } finally {
            rmSync(tmpDir, { recursive: true, force: true });
        }
    }, 15_000);
});
