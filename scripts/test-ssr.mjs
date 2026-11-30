import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { rolldown } from 'rolldown';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

// 1. Verify package.json ESM & global metadata
assert.equal(pkg.type, 'module', 'package.json must declare "type": "module"');
assert.equal(pkg.main, './dist/index.js', 'package.json main must point to ./dist/index.js');
assert.equal(pkg.types, './dist/index.d.ts', 'package.json types must point to ./dist/index.d.ts');
assert.deepEqual(pkg.exports['.'], {
    types: './dist/index.d.ts',
    import: './dist/index.js',
}, 'package.json exports["."] must expose ESM + types');
assert.equal(pkg.exports['./global'], './dist/hammer.global.min.js', 'package.json exports["./global"] must point to ./dist/hammer.global.min.js');
assert.equal(pkg.jsdelivr, 'dist/hammer.global.min.js', 'package.json jsdelivr must point to dist/hammer.global.min.js');
assert.equal(pkg.unpkg, 'dist/hammer.global.min.js', 'package.json unpkg must point to dist/hammer.global.min.js');
assert.deepEqual(pkg.sideEffects, ['./dist/hammer.global.js', './dist/hammer.global.min.js'], 'ESM dist/index.js must be marked side-effect-free while global builds list sideEffects');

// 2. Verify all expected dist/ artifacts, sourcemaps, and reproducible license banners
const requiredDistFiles = [
    'index.js',
    'index.js.map',
    'index.d.ts',
    'hammer.global.js',
    'hammer.global.js.map',
    'hammer.global.min.js',
    'hammer.global.min.js.map',
];
for (const file of requiredDistFiles) {
    const fullPath = path.join(distDir, file);
    assert.ok(statSync(fullPath).size > 0, `dist/${file} must exist and be non-empty`);
}

for (const mapFile of ['index.js.map', 'hammer.global.js.map', 'hammer.global.min.js.map']) {
    const map = JSON.parse(readFileSync(path.join(distDir, mapFile), 'utf8'));
    assert.ok(Array.isArray(map.sources) && map.sources.length > 0, `dist/${mapFile} must contain sources`);
    assert.ok(
        Array.isArray(map.sourcesContent) && map.sourcesContent.length === map.sources.length,
        `dist/${mapFile} must embed sourcesContent for every source`,
    );
}

const globalCode = readFileSync(path.join(distDir, 'hammer.global.js'), 'utf8');
const globalMinCode = readFileSync(path.join(distDir, 'hammer.global.min.js'), 'utf8');
for (const [name, code] of [['hammer.global.js', globalCode], ['hammer.global.min.js', globalMinCode]]) {
    assert.ok(code.startsWith(`/*! Hammer.JS - v${pkg.version}\n`), `dist/${name} must preserve license banner with version ${pkg.version}`);
    assert.ok(!/ - \d{4}-\d{2}-\d{2}/.test(code.slice(0, 200)), `dist/${name} banner must be deterministic (no build date)`);
}

// 3. Verify native ESM import in Node (SSR-safe, zero global pollution, full named exports)
const esmMod = await import('../dist/index.js');
assert.equal('Hammer' in globalThis, false, 'Importing ESM dist/index.js must not pollute globalThis.Hammer');
assert.equal(typeof esmMod.default, 'function', 'ESM default export must be Hammer function');
assert.equal(esmMod.default, esmMod.Hammer, 'ESM default and named Hammer exports must match');
assert.equal(esmMod.VERSION, pkg.version, 'Named VERSION export must match package.json version');
assert.equal(esmMod.Hammer.VERSION, pkg.version, 'Hammer.VERSION must match package.json version');

const expectedNamedExports = [
    'Hammer',
    'VERSION',
    'INPUT_START',
    'INPUT_MOVE',
    'INPUT_END',
    'INPUT_CANCEL',
    'STATE_POSSIBLE',
    'STATE_BEGAN',
    'STATE_CHANGED',
    'STATE_ENDED',
    'STATE_RECOGNIZED',
    'STATE_CANCELLED',
    'STATE_FAILED',
    'DIRECTION_NONE',
    'DIRECTION_LEFT',
    'DIRECTION_RIGHT',
    'DIRECTION_UP',
    'DIRECTION_DOWN',
    'DIRECTION_HORIZONTAL',
    'DIRECTION_VERTICAL',
    'DIRECTION_ALL',
    'Manager',
    'Input',
    'TouchAction',
    'Recognizer',
    'AttrRecognizer',
    'Tap',
    'Pan',
    'Swipe',
    'Pinch',
    'Rotate',
    'Press',
];
for (const name of expectedNamedExports) {
    assert.ok(name in esmMod, `ESM export "${name}" must exist`);
    if (name !== 'Hammer' && name !== 'VERSION') {
        assert.equal(esmMod[name], esmMod.Hammer[name], `ESM named export "${name}" must equal Hammer.${name}`);
    }
}

assert.throws(() => {
    esmMod.Recognizer();
}, TypeError, 'Calling Recognizer without `new` must throw TypeError');

// Verify SSR self-import via package name works when supported
const pkgMod = await import('hammerjs');
assert.equal(pkgMod.default, esmMod.default, 'Self-importing "hammerjs" must resolve to dist/index.js');

// 4. Verify opt-in global IIFE bundles in browser, Web Worker, frozen global, and null global sandboxes
for (const [label, code] of [['dist/hammer.global.js', globalCode], ['dist/hammer.global.min.js', globalMinCode]]) {
    // 4a. Browser window
    const winSandbox = { console };
    winSandbox.window = winSandbox;
    vm.runInNewContext(code, winSandbox, { filename: label });
    assert.equal(typeof winSandbox.Hammer, 'function', `${label} must expose window.Hammer`);
    assert.equal(winSandbox.Hammer.VERSION, pkg.version, `${label} window.Hammer.VERSION must match package.json`);
    assert.equal(typeof winSandbox.Hammer.Manager, 'function', `${label} must expose window.Hammer.Manager`);

    // 4b. Web Worker self (no window)
    const workerSandbox = { console };
    workerSandbox.self = workerSandbox;
    vm.runInNewContext(code, workerSandbox, { filename: label });
    assert.equal(typeof workerSandbox.Hammer, 'function', `${label} must expose self.Hammer in Web Workers`);

    // 4c. Frozen window global (must not throw)
    const frozenWin = Object.freeze({ console });
    vm.runInNewContext(code, { window: frozenWin, console }, { filename: label });
    assert.equal(frozenWin.Hammer, undefined, `${label} must not throw when window is frozen`);

    // 4d. SSR / headless context without window or self (must not throw)
    vm.runInNewContext(code, { console }, { filename: label });
}

// 5. Verify tree-shaking with Rolldown: importing only Manager + Pan drops all unused recognizers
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
                    import { Manager, Pan, DIRECTION_HORIZONTAL } from 'hammerjs';
                    export function attach(el) {
                        const mc = new Manager(el, { recognizers: [[Pan, { direction: DIRECTION_HORIZONTAL }]] });
                        mc.on('pan', console.log);
                        return mc;
                    }
                `;
            }
            return null;
        },
    }],
});
const { output } = await bundle.generate({ format: 'es', minify: true });
await bundle.close();
const shakenCode = output[0].code;
const shakenGz = gzipSync(shakenCode).length;
const fullMinGz = gzipSync(globalMinCode).length;

assert.ok(shakenCode.includes('panstart') || shakenCode.includes('pan'), 'Tree-shaken bundle must keep Pan recognizer');
for (const forbidden of ['pinchin', 'pinchout', 'rotate', 'doubletap', 'pressup', 'tapCount', 'swipe']) {
    assert.equal(
        shakenCode.includes(forbidden),
        false,
        `Tree-shaken { Manager, Pan } bundle should not retain unused recognizer token "${forbidden}"`,
    );
}
assert.ok(shakenGz < fullMinGz, `Tree-shaken bundle (${shakenGz} B gz) should be smaller than full bundle (${fullMinGz} B gz)`);

console.log(
    `OK: ESM/SSR/global/tree-shake checks passed (full min: ${(globalMinCode.length / 1024).toFixed(2)} kB / ${(fullMinGz / 1024).toFixed(2)} kB gz; tree-shaken Manager+Pan: ${(shakenCode.length / 1024).toFixed(2)} kB / ${(shakenGz / 1024).toFixed(2)} kB gz)`,
);
