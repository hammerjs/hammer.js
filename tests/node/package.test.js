import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
import { formatBanner } from '../../scripts/build.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const srcDir = path.join(rootDir, 'src');
const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

function listSourceFiles(dir, prefix = 'src') {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = `${prefix}/${entry.name}`;
        if (entry.isDirectory()) {
            out.push(...listSourceFiles(full, rel));
        } else {
            out.push(rel);
        }
    }
    return out;
}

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
    let nodeEsmCode;
    let minCode;
    let minEsmCode;

    beforeAll(() => {
        const newestSrc = Math.max(
            newestSourceMtimeMs(srcDir),
            statSync(path.join(rootDir, 'scripts', 'build.mjs')).mtimeMs,
            statSync(path.join(rootDir, 'package.json')).mtimeMs,
        );
        for (const file of ['hammer.js', 'hammer.mjs', 'hammer.node.mjs', 'hammer.min.js', 'hammer.min.js.map', 'hammer.min.mjs', 'hammer.min.mjs.map']) {
            const fullPath = path.join(rootDir, file);
            const st = statSync(fullPath);
            expect(st.size).toBeGreaterThan(0);
            if (st.mtimeMs + 1000 < newestSrc) {
                throw new Error(`Stale build artifact ${file}: run "npm run dist" first.`);
            }
        }
        builtCode = readFileSync(path.join(rootDir, 'hammer.js'), 'utf8');
        esmCode = readFileSync(path.join(rootDir, 'hammer.mjs'), 'utf8');
        nodeEsmCode = readFileSync(path.join(rootDir, 'hammer.node.mjs'), 'utf8');
        minCode = readFileSync(path.join(rootDir, 'hammer.min.js'), 'utf8');
        minEsmCode = readFileSync(path.join(rootDir, 'hammer.min.mjs'), 'utf8');
    });

    it('preserves 2.x UMD/CommonJS entrypoints alongside hammer.mjs and hammer.node.mjs ESM exports', () => {
        expect(pkg.main).toBe('hammer.js');
        expect(pkg.module).toBe('hammer.mjs');
        expect(pkg.jsdelivr).toBe('hammer.min.js');
        expect(pkg.unpkg).toBe('hammer.min.js');
        expect(pkg.sideEffects).toBe(true);
        expect(pkg.type).toBe('commonjs');
        expect(pkg.engines).toEqual({ node: '>=14.13.0' });
        expect(pkg.repository.url).toBe('git+https://github.com/hammerjs/hammer.js.git');
        expect(pkg.exports).toEqual({
            '.': {
                node: {
                    import: './hammer.node.mjs',
                    require: './hammer.js',
                },
                import: './hammer.mjs',
                require: './hammer.js',
                default: './hammer.js',
            },
            './hammer': './hammer.js',
            './hammer.js': './hammer.js',
            './hammer.mjs': './hammer.mjs',
            './hammer.node.mjs': './hammer.node.mjs',
            './hammer.min': './hammer.min.js',
            './hammer.min.js': './hammer.min.js',
            './hammer.min.js.map': './hammer.min.js.map',
            './hammer.min.mjs': './hammer.min.mjs',
            './hammer.min.mjs.map': './hammer.min.mjs.map',
            './LICENSE.md': './LICENSE.md',
            './package.json': './package.json',
            './src/*': './src/*',
        });
        expect(pkg.files).toEqual([
            'CHANGELOG.md',
            'hammer.js',
            'hammer.mjs',
            'hammer.node.mjs',
            'hammer.min.js',
            'hammer.min.js.map',
            'hammer.min.mjs',
            'hammer.min.mjs.map',
            'src/',
        ]);
    });

    it('emits versioned license banners, replaced VERSION, trailing newlines, CSP-safe code, and valid sourcemaps', () => {
        for (const [name, code] of [
            ['hammer.js', builtCode],
            ['hammer.mjs', esmCode],
            ['hammer.node.mjs', nodeEsmCode],
            ['hammer.min.js', minCode],
            ['hammer.min.mjs', minEsmCode],
        ]) {
            expect(code.startsWith(`/*! Hammer.JS - v${pkg.version} - `), `${name} banner`).toBe(true);
            expect(code.endsWith('\n'), `${name} trailing newline`).toBe(true);
            expect(code, `${name} unreplaced placeholder`).not.toContain('{{PKG_VERSION}}');
            expect(code, `${name} CSP eval`).not.toMatch(/\beval\s*\(/);
            expect(code, `${name} CSP Function constructor`).not.toMatch(/\bnew\s+Function\s*\(/);
        }
        expect(builtCode).toContain(`Hammer.VERSION = '${pkg.version}';`);
        expect(esmCode).toContain(`Hammer.VERSION = '${pkg.version}';`);
        expect(minCode.endsWith('//# sourceMappingURL=hammer.min.js.map\n')).toBe(true);
        expect(minEsmCode.endsWith('//# sourceMappingURL=hammer.min.mjs.map\n')).toBe(true);
        expect(minCode.match(/\/\/# sourceMappingURL=/g)).toHaveLength(1);
        expect(minEsmCode.match(/\/\/# sourceMappingURL=/g)).toHaveLength(1);

        for (const [mapFile, outFile, srcFile] of [
            ['hammer.min.js.map', 'hammer.min.js', 'hammer.js'],
            ['hammer.min.mjs.map', 'hammer.min.mjs', 'hammer.mjs'],
        ]) {
            const rawMap = readFileSync(path.join(rootDir, mapFile), 'utf8');
            expect(rawMap.endsWith('\n'), `${mapFile} ends with newline`).toBe(true);
            const map = JSON.parse(rawMap);
            expect(map.version).toBe(3);
            expect(map.file).toBe(outFile);
            expect(map.sources).toEqual([srcFile]);
            expect(typeof map.mappings).toBe('string');
            expect(map.mappings.length).toBeGreaterThan(100);
        }
    });

    it('formats deterministic UTC banner dates and validates SOURCE_DATE_EPOCH', () => {
        const prev = process.env.SOURCE_DATE_EPOCH;
        try {
            process.env.SOURCE_DATE_EPOCH = '0';
            expect(formatBanner(pkg)).toContain(`/*! Hammer.JS - v${pkg.version} - 1970-01-01`);
            expect(formatBanner(pkg)).toContain('Copyright (c) 1970 Hammer.js contributors;');

            process.env.SOURCE_DATE_EPOCH = '1700000000';
            expect(formatBanner(pkg)).toContain(`/*! Hammer.JS - v${pkg.version} - 2023-11-14`);

            // UTC year boundary (2023-12-31T23:59:59Z vs 2024-01-01T00:00:00Z)
            process.env.SOURCE_DATE_EPOCH = '1704067199';
            expect(formatBanner(pkg)).toContain(`/*! Hammer.JS - v${pkg.version} - 2023-12-31`);
            process.env.SOURCE_DATE_EPOCH = '1704067200';
            expect(formatBanner(pkg)).toContain(`/*! Hammer.JS - v${pkg.version} - 2024-01-01`);

            for (const bad of ['abc', '-1', '12.34', '   ', '99999999999999999999']) {
                process.env.SOURCE_DATE_EPOCH = bad;
                expect(() => formatBanner(pkg), `SOURCE_DATE_EPOCH=${bad}`).toThrow(/Invalid SOURCE_DATE_EPOCH/);
            }
        } finally {
            if (prev === undefined) {
                delete process.env.SOURCE_DATE_EPOCH;
            } else {
                process.env.SOURCE_DATE_EPOCH = prev;
            }
        }
    });

    it('loads hammer.mjs, hammer.min.mjs, and hammer.node.mjs in native Node ESM without CJS/ESM instance split', async () => {
        for (const rel of ['../../hammer.mjs', '../../hammer.min.mjs', '../../hammer.node.mjs']) {
            const esmMod = await import(new URL(rel, import.meta.url).href);
            const Hammer = esmMod.default;
            expect(typeof Hammer).toBe('function');
            expect(Hammer.VERSION).toBe(pkg.version);
            expect(esmMod.VERSION).toBe(pkg.version);
            expect(esmMod.STATE_PENDING).toBe(64);
            expect(typeof esmMod.Manager).toBe('function');
            expect(typeof esmMod.Pan).toBe('function');
            expect(typeof esmMod.QuickScale).toBe('function');

            // Exact bidirectional key equality (catches both missing and extra undefined named exports)
            expect(Object.keys(esmMod).sort(), `${rel}: exact named export set`).toEqual(
                ['default', ...Object.keys(Hammer)].sort(),
            );
            for (const key of Object.keys(Hammer)) {
                expect(esmMod[key], `${rel}: named export ${key} matches Hammer.${key}`).toBe(Hammer[key]);
            }
        }

        // Native Node.js: require('hammerjs') and import('hammerjs').default share one instance
        // in both CJS-first and ESM-first evaluation orders (no dual-package hazard).
        for (const esmFirst of [false, true]) {
            const snippet = esmFirst
                ? [
                    'import { createRequire } from "node:module";',
                    'const esm = await import("hammerjs");',
                    'const cjs = createRequire(import.meta.url)("hammerjs");',
                ]
                : [
                    'import { createRequire } from "node:module";',
                    'const cjs = createRequire(import.meta.url)("hammerjs");',
                    'const esm = await import("hammerjs");',
                ];
            const out = execFileSync(
                process.execPath,
                [
                    '--input-type=module',
                    '-e',
                    [
                        ...snippet,
                        'const req = createRequire(import.meta.url);',
                        'const directCjs = req("./hammer.js");',
                        'if (cjs !== directCjs || cjs !== req("hammerjs/hammer") || cjs !== req("hammerjs/hammer.js")) throw new Error("CJS self-ref mismatch");',
                        'if (typeof req("hammerjs/hammer.min") !== "function" || req("hammerjs/hammer.min") !== req("hammerjs/hammer.min.js")) throw new Error("hammer.min subpath invalid");',
                        'if (req("hammerjs/package.json").name !== "hammerjs") throw new Error("package.json subpath invalid");',
                        'if (!req.resolve("hammerjs/LICENSE.md").endsWith("LICENSE.md")) throw new Error("LICENSE.md subpath invalid");',
                        'if (!req.resolve("hammerjs/src/hammer.js").endsWith("src/hammer.js")) throw new Error("src/* subpath invalid");',
                        'let blocked = null;',
                        'try { req.resolve("hammerjs/scripts/build.mjs"); } catch (e) { blocked = e.code; }',
                        'if (blocked !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw new Error("Expected ERR_PACKAGE_PATH_NOT_EXPORTED, got " + blocked);',
                        'const nodeEsm = await import("hammerjs/hammer.node.mjs");',
                        'const standalone = await import("hammerjs/hammer.mjs");',
                        'const minEsm = await import("hammerjs/hammer.min.mjs");',
                        'if (cjs !== esm.default || cjs !== nodeEsm.default) throw new Error("CJS/ESM default mismatch");',
                        'const expected = ["default", ...Object.keys(cjs)].sort().join(",");',
                        'if (Object.keys(esm).sort().join(",") !== expected) throw new Error("Named export key set mismatch");',
                        'for (const k of Object.keys(cjs)) {',
                        '  if (esm[k] !== cjs[k]) throw new Error("Named export mismatch: " + k);',
                        '}',
                        'for (const [label, mod] of [["hammer.mjs", standalone], ["hammer.min.mjs", minEsm]]) {',
                        '  if (typeof mod.default !== "function") throw new Error(label + " default invalid");',
                        '  if (Object.keys(mod).sort().join(",") !== expected) throw new Error(label + " named export key set mismatch");',
                        '  for (const k of Object.keys(mod.default)) {',
                        '    if (mod[k] !== mod.default[k]) throw new Error(label + " named export mismatch: " + k);',
                        '  }',
                        '}',
                    ].join('\n'),
                ],
                { cwd: rootDir, encoding: 'utf8' },
            );
            expect(out).toBe('');
        }

        // Vitest's Node module runner isolates transformed modules from Node's require.cache,
        // so verify package self-reference resolves to hammer.node.mjs inside Vitest as well.
        const require = createRequire(path.join(rootDir, 'package.json'));
        expect(require('hammerjs')).toBe(require('./hammer.js'));

        const selfMod = await import('hammerjs');
        const directNodeMod = await import(new URL('../../hammer.node.mjs', import.meta.url).href);
        expect(selfMod.default).toBe(directNodeMod.default);
        expect(selfMod.Pan).toBe(directNodeMod.default.Pan);

        const selfEsmMod = await import('hammerjs/hammer.mjs');
        const directMod = await import(new URL('../../hammer.mjs', import.meta.url).href);
        expect(selfEsmMod.default).toBe(directMod.default);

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

    it('exposes Hammer on self in Web Worker environments without window (UMD and ESM)', () => {
        for (const code of [builtCode, minCode]) {
            const workerSelf = {};
            runInSandbox(code, { self: workerSelf });
            expect(typeof workerSelf.Hammer).toBe('function');
            expect(workerSelf.Hammer.VERSION).toBe(pkg.version);
        }
        for (const rel of ['./hammer.mjs', './hammer.min.mjs']) {
            const out = execFileSync(
                process.execPath,
                [
                    '--input-type=module',
                    '-e',
                    `globalThis.self = {}; const m = await import(${JSON.stringify(rel)}); if (globalThis.self.Hammer !== m.default) throw new Error('missing self.Hammer');`,
                ],
                { cwd: rootDir, encoding: 'utf8' },
            );
            expect(out).toBe('');
        }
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
        const paths = packInfo.files.map((f) => f.path).sort();
        const expected = [
            'CHANGELOG.md',
            'LICENSE.md',
            'README.md',
            'hammer.js',
            'hammer.min.js',
            'hammer.min.js.map',
            'hammer.min.mjs',
            'hammer.min.mjs.map',
            'hammer.mjs',
            'hammer.node.mjs',
            'package.json',
            ...listSourceFiles(srcDir),
        ].sort();
        expect(paths).toEqual(expected);
    });

    it('keeps package-lock.json version, engines, and devDependencies in sync with package.json', () => {
        const lock = JSON.parse(readFileSync(path.join(rootDir, 'package-lock.json'), 'utf8'));
        expect(lock.version).toBe(pkg.version);
        expect(lock.packages[''].version).toBe(pkg.version);
        expect(lock.packages[''].devDependencies).toEqual(pkg.devDependencies);
        expect(lock.packages[''].engines).toEqual(pkg.engines);
    });

    it('preserves unmangled 2.x properties (_super, _timer, domHandler, handlers, requireFail, _minPointers) in hammer.min.js and hammer.min.mjs', async () => {
        const minEsmMod = await import(new URL('../../hammer.min.mjs', import.meta.url).href);
        for (const H of [assertCjsExports(minCode), minEsmMod.default]) {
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
        }
    });

    it('loads safely with frozen window, null window/document, and missing navigator (UMD and ESM)', () => {
        for (const code of [builtCode, minCode]) {
            const frozenWin = Object.freeze({});
            assertCjsExports(code, { window: frozenWin, document: null });

            const touchWin = { ontouchstart: null };
            touchWin.window = touchWin;
            runInSandbox(code, { window: touchWin, document: {} });
            expect(touchWin.Hammer.VERSION).toBe(pkg.version);
        }
        for (const rel of ['./hammer.mjs', './hammer.min.mjs']) {
            const out = execFileSync(
                process.execPath,
                [
                    '--input-type=module',
                    '-e',
                    `globalThis.window = Object.freeze({}); globalThis.document = null; const m = await import(${JSON.stringify(rel)}); if (typeof m.default !== 'function' || m.VERSION !== ${JSON.stringify(pkg.version)}) throw new Error('frozen ESM load failed');`,
                ],
                { cwd: rootDir, encoding: 'utf8' },
            );
            expect(out).toBe('');
        }
    });
});
