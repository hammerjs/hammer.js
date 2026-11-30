'use strict';

const vm = require('vm');

function runInSandbox(code, extraGlobals) {
    const sandbox = {
        setTimeout,
        clearTimeout,
        ...extraGlobals
    };
    vm.runInNewContext(code, sandbox);
    return sandbox;
}

function createAmdSpy() {
    const spy = {exported: null};
    spy.define = (factory) => {
        spy.exported = factory();
    };
    spy.define.amd = true;
    return spy;
}

module.exports = (grunt) => {
    grunt.registerTask('test-ssr', 'Verify hammer.js and hammer.min.js load cleanly in Node.js without window or document', () => {
        const pkg = grunt.config('pkg');

        function assertCjsExports(code, label, extraGlobals) {
            const mod = {exports: {}};
            runInSandbox(code, {module: mod, exports: mod.exports, ...extraGlobals});
            if (typeof mod.exports !== 'function' || typeof mod.exports.Manager !== 'function' ||
                mod.exports.VERSION !== pkg.version) {
                grunt.fail.fatal(`${label} failed to export Hammer with version ${pkg.version} (got ${mod.exports.VERSION})`);
            }
            return mod.exports;
        }

        // 1. CommonJS / Node.js SSR & bare runtime on built hammer.js
        const builtCode = grunt.file.read('hammer.js');
        assertCjsExports(builtCode, 'SSR CommonJS load of hammer.js');
        runInSandbox(builtCode);

        // 2. Minified hammer.min.js CommonJS, strict mode, and bare runtime
        if (!grunt.file.exists('hammer.min.js')) {
            grunt.fail.fatal('hammer.min.js must be built before test-ssr');
        }
        const minCode = grunt.file.read('hammer.min.js');
        const minHammer = assertCjsExports(minCode, 'SSR CommonJS load of hammer.min.js');
        if (!minCode.includes("'use strict'") && !minCode.includes('"use strict"')) {
            grunt.fail.fatal('hammer.min.js must preserve strict mode directive');
        }
        let strictThrew = false;
        try {
            const UnboundRecognizer = minHammer.Recognizer;
            UnboundRecognizer();
        } catch (err) {
            strictThrew = err?.name === 'TypeError';
        }
        if (!strictThrew) {
            grunt.fail.fatal('hammer.min.js Recognizer must throw TypeError when invoked without new');
        }
        runInSandbox(minCode);

        // 3. Frozen window and null window/document globals
        assertCjsExports(builtCode, 'hammer.js with frozen window global', {window: Object.freeze({})});
        runInSandbox(builtCode, {window: null, document: null, navigator: null});

        // 4. Web Worker runtime with `self` global (no `window`) exposes self.Hammer
        const workerSelf = {};
        runInSandbox(builtCode, {self: workerSelf});
        if (typeof workerSelf.Hammer !== 'function') {
            grunt.fail.fatal('hammer.js must expose Hammer on self when window is undefined (Web Worker fallback)');
        }

        // 5. UMD AMD-only loader and CommonJS + AMD coexistence (e.g. Electron / Monaco / RequireJS pages)
        const amd = createAmdSpy();
        runInSandbox(builtCode, {define: amd.define});
        if (typeof amd.exported !== 'function' || amd.exported.VERSION !== pkg.version) {
            grunt.fail.fatal('hammer.js failed to export via AMD define()');
        }

        for (const [label, code] of [['hammer.js', builtCode], ['hammer.min.js', minCode]]) {
            const coexAmd = createAmdSpy();
            assertCjsExports(code, `${label} with CJS + AMD coexistence`, {define: coexAmd.define});
            if (coexAmd.exported !== null) {
                grunt.fail.fatal(`${label} should not invoke AMD define() when CommonJS module.exports is present`);
            }
        }

        // 6. Package metadata: UMD/CommonJS distribution
        if (pkg.sideEffects !== true) {
            grunt.fail.fatal('package.json must explicitly set "sideEffects": true');
        }
        if (pkg.module !== undefined || pkg.exports !== undefined) {
            grunt.fail.fatal('package.json must not set "module" or "exports" in 3.0 UMD-only build');
        }

        grunt.log.ok('SSR/UMD load passed (CommonJS, AMD, CJS+AMD coexistence, minified, bare runtime, frozen window, and Web Worker).');
    });
};
