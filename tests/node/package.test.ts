import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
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
            import: './dist/index.js',
        });
        expect(pkg.exports['./global']).toEqual({
            types: './dist/hammer.global.d.ts',
            import: './dist/hammer.global.js',
        });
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
        for (const internalName of ['session', 'stopped', 'curRecognizer', 'handlePointer', 'emitFrame', 'isForcedStopped', 'claimRecognizer', 'releaseRecognizer', 'detachLinks', 'requireFail', 'simultaneous', 'setManager', 'setState']) {
            expect(new RegExp(`\\b${internalName}\\s*[:(]`).test(dtsCode)).toBe(false);
        }
    });

    it('loads dist/index.js cleanly in Node SSR without polluting globalThis.Hammer', async () => {
        const esmMod = await import('../../dist/index.js');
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
            'Recognizer',
            'SimpleRecognizer',
            'Tap',
            'Pan',
            'Swipe',
            'Pinch',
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

    it('exposes window/self Hammer in global IIFE bundles and guards frozen or headless globals', () => {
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
                'Recognizer',
                'SimpleRecognizer',
                'Pan',
                'Pinch',
                'Press',
                'Rotate',
                'Swipe',
                'Tap',
            ]) {
                expect(typeof winHammer[key]).toBe('function');
            }
            const GlobalRecognizer = winHammer.Recognizer as { prototype: Record<string, unknown> };
            const GlobalSimple = winHammer.SimpleRecognizer as new () => Record<string, unknown>;
            for (const hook of ['emitEvent', 'completeAsync', 'isStopped']) {
                expect(typeof GlobalRecognizer.prototype[hook]).toBe('function');
            }
            expect(new GlobalSimple().minPointers).toBe(1);

            // Web Worker self (no window)
            const workerSandbox: Record<string, unknown> = { console };
            workerSandbox.self = workerSandbox;
            vm.runInNewContext(code, workerSandbox, { filename: label });
            expect(typeof workerSandbox.Hammer).toBe('function');

            // Frozen window global (must not throw)
            const frozenWin = Object.freeze({ console }) as Record<string, unknown>;
            expect(() => vm.runInNewContext(code, { window: frozenWin, console }, { filename: label })).not.toThrow();
            expect(frozenWin.Hammer).toBeUndefined();

            // SSR / headless context without window or self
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
            for (const forbidden of ['"pinch"', "'pinch'", 'rotate', 'doubletap', 'pressup', 'posThreshold', 'swipe']) {
                expect(shakenCode.includes(forbidden)).toBe(false);
            }
            const globalMinBuf = Buffer.from(globalMinCode);
            const shakenBuf = Buffer.from(shakenCode);
            const globalMinBrotli = brotliCompressSync(globalMinBuf).length;
            const shakenBrotli = brotliCompressSync(shakenBuf).length;
            const dtsBuf = readFileSync(path.join(distDir, 'index.d.ts'));
            const dtsBrotli = brotliCompressSync(dtsBuf).length;

            // Bundle-size budgets (see CONSTRAINTS.md)
            expect(globalMinBuf.length).toBeLessThanOrEqual(30_500);
            expect(globalMinBrotli).toBeLessThanOrEqual(8_500);
            expect(dtsBuf.length).toBeLessThanOrEqual(26_000);
            expect(dtsBrotli).toBeLessThanOrEqual(5_500);
            expect(gzipSync(shakenBuf).length).toBeLessThan(gzipSync(globalMinBuf).length);
            expect(shakenBrotli).toBeLessThan(globalMinBrotli * 0.92);
        } finally {
            await bundle.close();
        }
    });

    it('matches public .d.ts and runtime API snapshots (and keeps HammerGlobal in sync)', async () => {
        const indexDts = readFileSync(path.join(distDir, 'index.d.ts'), 'utf8');
        const globalDts = readFileSync(path.join(distDir, 'hammer.global.d.ts'), 'utf8');
        await expect(indexDts).toMatchFileSnapshot('./__snapshots__/index.d.ts.snap');
        await expect(globalDts).toMatchFileSnapshot('./__snapshots__/hammer.global.d.ts.snap');

        const esmMod = await import('../../dist/index.js') as Record<string, unknown>;
        const esmExports: Record<string, unknown> = {};
        for (const name of Object.keys(esmMod).sort()) {
            const value = esmMod[name];
            if (name === 'VERSION') {
                esmExports[name] = 'string';
            } else if (typeof value === 'function') {
                const fn = value as { prototype?: Record<string, unknown>; defaults?: unknown };
                const staticKeys = Object.getOwnPropertyNames(fn)
                    .filter((k) => k !== 'length' && k !== 'name' && k !== 'prototype')
                    .sort();
                const protoKeys = fn.prototype
                    ? Object.getOwnPropertyNames(fn.prototype).filter((k) => k !== 'constructor').sort()
                    : [];
                esmExports[name] = {
                    type: 'class',
                    staticKeys,
                    protoKeys,
                    ...(fn.defaults !== undefined ? { defaults: fn.defaults } : {}),
                };
            } else {
                esmExports[name] = typeof value;
            }
        }

        const globalCode = readFileSync(path.join(distDir, 'hammer.global.js'), 'utf8');
        const winSandbox: Record<string, unknown> = { console };
        winSandbox.window = winSandbox;
        vm.runInNewContext(globalCode, winSandbox, { filename: 'hammer.global.js' });
        const winHammer = winSandbox.Hammer as Record<string, unknown>;
        const globalKeys = Object.getOwnPropertyNames(winHammer)
            .filter((k) => k !== 'length' && k !== 'name' && k !== 'prototype')
            .sort();

        // Ensure dist/hammer.global.d.ts declares the exact same static keys as runtime window.Hammer
        const dtsGlobalKeys = Array.from(globalDts.matchAll(/^\s+readonly\s+(\w+):/gm), (m) => m[1]).sort();
        expect(globalKeys).toEqual(dtsGlobalKeys);

        await expect(`${JSON.stringify({ esmExports, globalKeys }, null, 2)}\n`)
            .toMatchFileSnapshot('./__snapshots__/runtime-api.json.snap');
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
                    "import Hammer, { SimpleRecognizer, Manager, Pan, Pinch, Press, Rotate, Swipe, Tap, VERSION, type EnableOption, type ManagerOptions, type SimpleRecognizerOptions, type CardinalDirection, type DirectionOption, type GestureDirection, type GesturePhase, type PanOptions, type PinchEvent, type GestureFrame, type RecognizerEvent, type RecognizerEventListener, type RecognizerState, type RotateEvent, type TapEvent, type TouchAction } from 'hammerjs';",
                    '',
                    'interface CustomOptions extends SimpleRecognizerOptions {',
                    '    threshold?: number;',
                    '}',
                    '',
                    'class CustomRecognizer extends SimpleRecognizer<CustomOptions> {',
                    '    static override readonly defaults: Readonly<CustomOptions> = Object.freeze({ event: "custom", pointers: 1, threshold: 5 });',
                    '    protected override test(frame: GestureFrame): boolean {',
                    '        return super.test(frame) && frame.distance > (this.options.threshold ?? 0);',
                    '    }',
                    '    protected override emit(frame: GestureFrame): void {',
                    '        super.emit(frame, { customMetric: frame.distance });',
                    '    }',
                    '}',
                    '',
                    'class CustomPan extends Pan {',
                    '    protected override emit(frame: GestureFrame): void {',
                    '        super.emit(frame, { customTag: "pan" });',
                    '    }',
                    '}',
                    '',
                    'export function setup(el: HTMLElement): Hammer {',
                    '    const mc: Hammer = new Hammer(el);',
                    '    const pan: Pan | null = mc.get("pan");',
                    '    pan?.set({ direction: "horizontal", threshold: 5 });',
                    '    const card: CardinalDirection = "left";',
                    '    const dirs: DirectionOption = [card, "right"];',
                    '    pan?.set({ direction: dirs });',
                    '    // @ts-expect-error "none" is not a valid DirectionOption',
                    '    pan?.set({ direction: "none" });',
                    '    const action: TouchAction = "pan-y";',
                    '    mc.set({ touchAction: action });',
                    '    // @ts-expect-error Manager.touchAction is read-only',
                    '    mc.touchAction = "none";',
                    '    // @ts-expect-error Manager.recognizers is readonly',
                    '    mc.recognizers.push(new Pan());',
                    '    // @ts-expect-error Manager.options is read-only',
                    '    mc.options.domEvents = true;',
                    '    // @ts-expect-error Manager.element is read-only',
                    '    mc.element = el;',
                    '    // @ts-expect-error Recognizer.state is read-only',
                    '    if (pan) pan.state = "failed";',
                    '    // @ts-expect-error Recognizer.manager is read-only',
                    '    if (pan) pan.manager = null;',
                    '    // @ts-expect-error Recognizer.options is read-only',
                    '    if (pan) pan.options.threshold = 5;',
                    '    // @ts-expect-error static defaults are readonly',
                    '    Pan.defaults.threshold = 5;',
                    '    const state: RecognizerState | undefined = pan?.state;',
                    '    void state;',
                    '    mc.get("swipe")?.set({ direction: "all" });',
                    '    mc.get("tap")?.set({ taps: 2 });',
                    '    // @ts-expect-error taps is not a valid PanOptions property',
                    '    mc.get("pan")?.set({ taps: 2 });',
                    '    // @ts-expect-error typo in PanOptions must be caught at compile time',
                    '    new Pan({ thresold: 5 });',
                    '    const enableCheck: EnableOption = (rec) => rec.options.event === "pan";',
                    '    const panOpts: PanOptions = { direction: "all", threshold: 5, enable: enableCheck };',
                    '    const readonlyTypes = ["touch", "pen"] as const;',
                    '    const readonlyRecs = [new Pan(panOpts), new CustomPan(), new Swipe({ direction: "vertical" }), new Pinch(), new Rotate(), new Press(), new Tap(), new CustomRecognizer()] as const;',
                    '    const custom = new Manager(el, {',
                    '        pointerTypes: readonlyTypes,',
                    '        cssProps: Object.freeze({ userSelect: "none" }),',
                    '        recognizers: readonlyRecs,',
                    '    });',
                    '    const chained: Manager = custom.add(new Pan()).add(new Tap());',
                    '    void chained;',
                    '    const onPan: RecognizerEventListener = (ev: RecognizerEvent) => {',
                    '        const phase: GesturePhase = ev.phase;',
                    '        const dir: GestureDirection = ev.direction;',
                    '        const spd: number = ev.speed;',
                    '        const pressure: number | undefined = ev.pointers[0]?.pressure;',
                    '        // @ts-expect-error scale is only present on PinchEvent',
                    '        void ev.scale;',
                    '        // @ts-expect-error offsetDirection was removed from RecognizerEvent',
                    '        void ev.offsetDirection;',
                    '        custom.emit("pan", ev);',
                    '        // @ts-expect-error emitting tap requires TapEvent with tapCount',
                    '        custom.emit("tap", ev);',
                    '        // @ts-expect-error emitting pinch requires PinchEvent with scale',
                    '        custom.emit("pinch", ev);',
                    '        custom.emit("tap", { ...ev, tapCount: 1 });',
                    '        void [phase, dir, spd, pressure];',
                    '    };',
                    '    custom.on("pan", onPan, { once: true });',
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
                    '    // @ts-expect-error @internal members are stripped from published .d.ts',
                    '    void mc.session;',
                    '    // @ts-expect-error @internal members are stripped from published .d.ts',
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
                for (const file of ['esm.ts', 'global-entry.ts']) {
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
    });
});
