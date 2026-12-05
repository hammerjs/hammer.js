import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const srcDir = path.join(rootDir, 'src');
const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

function newestSourceMtimeMs(dir) {
    let newest = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            newest = Math.max(newest, newestSourceMtimeMs(full));
        } else if (entry.name.endsWith('.js')) {
            newest = Math.max(newest, statSync(full).mtimeMs);
        }
    }
    return newest;
}

function runInSandbox(code, extraGlobals = {}) {
    const sandbox = {
        setTimeout,
        clearTimeout,
        ...extraGlobals,
    };
    vm.runInNewContext(code, sandbox);
    return sandbox;
}

function createAmdSpy() {
    const spy = { exported: null };
    spy.define = (factory) => {
        spy.exported = factory();
    };
    spy.define.amd = true;
    return spy;
}

function assertCjsExports(code, extraGlobals = {}) {
    const mod = { exports: {} };
    runInSandbox(code, { module: mod, exports: mod.exports, ...extraGlobals });
    expect(typeof mod.exports).toBe('function');
    expect(typeof mod.exports.Manager).toBe('function');
    expect(typeof mod.exports.QuickScale).toBe('function');
    expect(mod.exports.STATE_PENDING).toBe(64);
    expect(mod.exports.VERSION).toBe(pkg.version);
    return mod.exports;
}

describe('Package metadata, dist artifacts, and UMD/SSR sandboxes', () => {
    let builtCode;
    let esmCode;
    let minCode;
    let minEsmCode;

    beforeAll(() => {
        const newestSrc = newestSourceMtimeMs(srcDir);
        for (const file of ['hammer.js', 'hammer.mjs', 'hammer.min.js', 'hammer.min.js.map', 'hammer.min.mjs', 'hammer.min.mjs.map']) {
            const fullPath = path.join(rootDir, file);
            const st = statSync(fullPath);
            expect(st.size).toBeGreaterThan(0);
            if (st.mtimeMs + 1000 < newestSrc) {
                throw new Error(`Stale build artifact ${file}: run "npm run dist" first.`);
            }
        }
        builtCode = readFileSync(path.join(rootDir, 'hammer.js'), 'utf8');
        esmCode = readFileSync(path.join(rootDir, 'hammer.mjs'), 'utf8');
        minCode = readFileSync(path.join(rootDir, 'hammer.min.js'), 'utf8');
        minEsmCode = readFileSync(path.join(rootDir, 'hammer.min.mjs'), 'utf8');
    });

    it('preserves 2.x UMD/CommonJS entrypoints alongside hammer.mjs ESM export', () => {
        expect(pkg.main).toBe('hammer.js');
        expect(pkg.module).toBe('hammer.mjs');
        expect(pkg.jsdelivr).toBe('hammer.min.js');
        expect(pkg.unpkg).toBe('hammer.min.js');
        expect(pkg.sideEffects).toBe(true);
        expect(pkg.type).toBeUndefined();
        expect(pkg.exports).toEqual({
            '.': {
                import: './hammer.mjs',
                require: './hammer.js',
                default: './hammer.js',
            },
            './hammer': './hammer.js',
            './hammer.js': './hammer.js',
            './hammer.mjs': './hammer.mjs',
            './hammer.min': './hammer.min.js',
            './hammer.min.js': './hammer.min.js',
            './hammer.min.js.map': './hammer.min.js.map',
            './hammer.min.mjs': './hammer.min.mjs',
            './hammer.min.mjs.map': './hammer.min.mjs.map',
            './package.json': './package.json',
            './src/*': './src/*',
        });
        expect(pkg.files).toEqual([
            'CHANGELOG.md',
            'hammer.js',
            'hammer.mjs',
            'hammer.min.js',
            'hammer.min.js.map',
            'hammer.min.mjs',
            'hammer.min.mjs.map',
            'src/',
        ]);
    });

    it('emits versioned license banners, replaced VERSION, and valid sourcemaps', () => {
        expect(builtCode.startsWith(`/*! Hammer.JS - v${pkg.version} - `)).toBe(true);
        expect(esmCode.startsWith(`/*! Hammer.JS - v${pkg.version} - `)).toBe(true);
        expect(minCode.startsWith(`/*! Hammer.JS - v${pkg.version} - `)).toBe(true);
        expect(minEsmCode.startsWith(`/*! Hammer.JS - v${pkg.version} - `)).toBe(true);
        expect(builtCode).toContain(`Hammer.VERSION = '${pkg.version}';`);
        expect(esmCode).toContain(`Hammer.VERSION = '${pkg.version}';`);
        expect(builtCode).not.toContain('{{PKG_VERSION}}');
        expect(esmCode).not.toContain('{{PKG_VERSION}}');
        expect(minCode).toContain('//# sourceMappingURL=hammer.min.js.map');
        expect(minEsmCode).toContain('//# sourceMappingURL=hammer.min.mjs.map');

        for (const [mapFile, outFile, srcFile] of [
            ['hammer.min.js.map', 'hammer.min.js', 'hammer.js'],
            ['hammer.min.mjs.map', 'hammer.min.mjs', 'hammer.mjs'],
        ]) {
            const map = JSON.parse(readFileSync(path.join(rootDir, mapFile), 'utf8'));
            expect(map.version).toBe(3);
            expect(map.file).toBe(outFile);
            expect(map.sources).toEqual([srcFile]);
            expect(typeof map.mappings).toBe('string');
            expect(map.mappings.length).toBeGreaterThan(100);
        }
    });

    it('loads hammer.mjs and hammer.min.mjs in native Node ESM with default and every static named export', async () => {
        for (const rel of ['../../hammer.mjs', '../../hammer.min.mjs']) {
            const esmMod = await import(new URL(rel, import.meta.url).href);
            const Hammer = esmMod.default;
            expect(typeof Hammer).toBe('function');
            expect(Hammer.VERSION).toBe(pkg.version);
            expect(esmMod.VERSION).toBe(pkg.version);
            expect(esmMod.STATE_PENDING).toBe(64);
            expect(typeof esmMod.Manager).toBe('function');
            expect(typeof esmMod.Pan).toBe('function');
            expect(typeof esmMod.QuickScale).toBe('function');

            for (const key of Object.keys(Hammer)) {
                expect(esmMod[key], `${rel}: named export ${key} matches Hammer.${key}`).toBe(Hammer[key]);
            }
        }

        // Package self-references resolve via exports
        const selfMod = await import('hammerjs');
        const directMod = await import(new URL('../../hammer.mjs', import.meta.url).href);
        expect(selfMod.default).toBe(directMod.default);
        expect(selfMod.Pan).toBe(directMod.default.Pan);

        const selfMinMod = await import('hammerjs/hammer.min.mjs');
        const directMinMod = await import(new URL('../../hammer.min.mjs', import.meta.url).href);
        expect(selfMinMod.default).toBe(directMinMod.default);
    });

    it('loads hammer.js and hammer.min.js in CommonJS SSR, strict mode, and bare runtimes', () => {
        assertCjsExports(builtCode);
        expect(() => runInSandbox(builtCode)).not.toThrow();

        const minHammer = assertCjsExports(minCode);
        let strictErr = null;
        try {
            const UnboundRecognizer = minHammer.Recognizer;
            UnboundRecognizer();
        } catch (err) {
            strictErr = err;
        }
        expect(strictErr && strictErr.name).toBe('TypeError');
        expect(() => runInSandbox(minCode)).not.toThrow();
    });

    it('exposes Hammer on self in Web Worker environments without window', () => {
        const workerSelf = {};
        runInSandbox(builtCode, { self: workerSelf });
        expect(typeof workerSelf.Hammer).toBe('function');
        expect(workerSelf.Hammer.VERSION).toBe(pkg.version);
    });

    it('supports AMD-only loaders and prefers CommonJS when both CJS and AMD exist', () => {
        const amd = createAmdSpy();
        runInSandbox(builtCode, { define: amd.define });
        expect(typeof amd.exported).toBe('function');
        expect(amd.exported.VERSION).toBe(pkg.version);

        for (const code of [builtCode, minCode]) {
            const coexAmd = createAmdSpy();
            assertCjsExports(code, { define: coexAmd.define });
            expect(coexAmd.exported).toBeNull();
        }
    });

    it('packs only shipped dist, src, and metadata files (no tests or scripts)', () => {
        const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
            cwd: rootDir,
            encoding: 'utf8',
        });
        const parsed = JSON.parse(out);
        const packInfo = Array.isArray(parsed) ? parsed[0] : (parsed.files ? parsed : parsed[pkg.name]);
        const paths = packInfo.files.map((f) => f.path);
        expect(paths).toContain('hammer.js');
        expect(paths).toContain('hammer.mjs');
        expect(paths).toContain('hammer.min.js');
        expect(paths).toContain('hammer.min.js.map');
        expect(paths).toContain('hammer.min.mjs');
        expect(paths).toContain('hammer.min.mjs.map');
        expect(paths).toContain('src/hammer.js');
        expect(paths.some((p) => p.startsWith('tests/') || p.startsWith('scripts/'))).toBe(false);
    });

    it('keeps package-lock.json version, engines, and devDependencies in sync with package.json', () => {
        const lock = JSON.parse(readFileSync(path.join(rootDir, 'package-lock.json'), 'utf8'));
        expect(lock.version).toBe(pkg.version);
        expect(lock.packages[''].version).toBe(pkg.version);
        expect(lock.packages[''].devDependencies).toEqual(pkg.devDependencies);
        expect(lock.packages[''].engines).toEqual(pkg.engines);
    });

    it('preserves unmangled 2.x properties (_super, _timer, domHandler, handlers, requireFail, _minPointers) in hammer.min.js', () => {
        const H = assertCjsExports(minCode);
        const noop = () => {};
        const el = {
            style: { getPropertyValue: () => '', getPropertyPriority: () => '', setProperty: noop, removeProperty: noop },
            addEventListener: noop,
            removeEventListener: noop,
        };
        const mc = new H.Manager(el, { inputClass: H.MouseInput });
        const tap = new H.Tap();
        const press = new H.Press();
        mc.add([tap, press]);

        expect(typeof mc.input.domHandler).toBe('function');
        expect(typeof mc.handlers).toBe('object');
        expect(typeof mc.oldCssProps).toBe('object');
        expect(typeof mc.touchAction.appliedNative).toBe('boolean');
        expect(typeof tap.id).toBe('number');
        expect(Array.isArray(tap.requireFail)).toBe(true);
        expect(typeof tap.simultaneous).toBe('object');
        expect(press._timer).toBeNull();
        expect(H.Pan.prototype._super).toBe(H.AttrRecognizer.prototype);
        expect(typeof H.AttrRecognizer.prototype._minPointers).toBe('number');
        expect(H.defaults.preset[3][0]).toBe(H.Pan);
        expect(H.defaults.preset[7][0]).toBe(H.QuickScale);
        mc.destroy();
    });

    it('loads safely with frozen window, null window/document, and missing navigator', () => {
        for (const code of [builtCode, minCode]) {
            const frozenWin = Object.freeze({});
            assertCjsExports(code, { window: frozenWin, document: null });

            const touchWin = { ontouchstart: null };
            touchWin.window = touchWin;
            runInSandbox(code, { window: touchWin, document: {} });
            expect(touchWin.Hammer.VERSION).toBe(pkg.version);
        }
    });
});
