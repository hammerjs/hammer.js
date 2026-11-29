'use strict';

var vm = require('vm');

function runInSandbox(code, extraGlobals) {
    var sandbox = Object.assign({
        setTimeout: setTimeout,
        clearTimeout: clearTimeout
    }, extraGlobals);
    vm.runInNewContext(code, sandbox);
    return sandbox;
}

// Note: Running Node/SSR load checks as a Grunt task is a bit of an odd place
// for tests, but for now this is the easiest way to test importing Hammer in a Node
// environment (CommonJS, bare VM, frozen window, and Web Worker) without window or document.
module.exports = function(grunt) {
    grunt.registerTask('test-ssr', 'Verify hammer.js and hammer.min.js load cleanly in Node.js without window or document', function() {
        var pkg = grunt.config('pkg');

        // 1. CommonJS / Node.js SSR without window, document, navigator, or self (using built hammer.js)
        var builtCode = grunt.file.read('hammer.js');
        var cjsModule = {exports: {}};
        runInSandbox(builtCode, {module: cjsModule, exports: cjsModule.exports});
        if (typeof cjsModule.exports !== 'function' || typeof cjsModule.exports.Manager !== 'function' ||
            cjsModule.exports.VERSION !== pkg.version) {
            grunt.fail.fatal('SSR CommonJS load failed to export Hammer with version ' + pkg.version + ' (got ' + cjsModule.exports.VERSION + ')');
        }

        // 2. Bare runtime without window, document, navigator, or module
        runInSandbox(builtCode);

        // 3. Minified hammer.min.js loads cleanly in Node SSR (CommonJS + bare) with pkg.version
        if (!grunt.file.exists('hammer.min.js')) {
            grunt.fail.fatal('hammer.min.js must be built before test-ssr');
        }
        var minCode = grunt.file.read('hammer.min.js');
        var minModule = {exports: {}};
        runInSandbox(minCode, {module: minModule, exports: minModule.exports});
        if (typeof minModule.exports !== 'function' || minModule.exports.VERSION !== pkg.version) {
            grunt.fail.fatal('SSR CommonJS load of hammer.min.js failed');
        }
        // Verify hammer.min.js retains strict mode (unbound constructor call throws TypeError instead of mutating global)
        var strictThrew = false;
        try {
            var UnboundRecognizer = minModule.exports.Recognizer;
            UnboundRecognizer();
        } catch (err) {
            strictThrew = !!(err && err.name === 'TypeError');
        }
        if (!strictThrew) {
            grunt.fail.fatal('hammer.min.js must execute in strict mode');
        }
        runInSandbox(minCode);

        // 4. Frozen window and null window/document globals load cleanly without throwing
        var frozenMod = {exports: {}};
        runInSandbox(builtCode, {window: Object.freeze({}), module: frozenMod, exports: frozenMod.exports});
        if (typeof frozenMod.exports !== 'function') {
            grunt.fail.fatal('hammer.js failed to load with frozen window global');
        }
        runInSandbox(builtCode, {window: null, document: null, navigator: null});

        // 5. Web Worker runtime with `self` global (no `window`) exposes self.Hammer
        var workerSelf = {};
        runInSandbox(builtCode, {self: workerSelf});
        if (typeof workerSelf.Hammer !== 'function') {
            grunt.fail.fatal('hammer.js must expose Hammer on self when window is undefined (Web Worker fallback)');
        }

        // 6. UMD AMD-only loader and CommonJS + AMD coexistence (e.g. Electron / Monaco / RequireJS pages)
        var amdExport = null;
        var amdDefine = function(factory) {
            amdExport = factory();
        };
        amdDefine.amd = true;
        runInSandbox(builtCode, {define: amdDefine});
        if (typeof amdExport !== 'function' || amdExport.VERSION !== pkg.version) {
            grunt.fail.fatal('hammer.js failed to export via AMD define()');
        }

        var coexModule = {exports: {}};
        var coexAmdExport = null;
        var coexDefine = function(factory) {
            coexAmdExport = factory();
        };
        coexDefine.amd = true;
        runInSandbox(builtCode, {module: coexModule, exports: coexModule.exports, define: coexDefine});
        if (typeof coexModule.exports !== 'function' || coexModule.exports.VERSION !== pkg.version) {
            grunt.fail.fatal('hammer.js must populate module.exports when both CommonJS and AMD define.amd are present');
        }
        if (coexAmdExport !== null) {
            grunt.fail.fatal('hammer.js should not invoke AMD define() when CommonJS module.exports is present');
        }

        var minCoexModule = {exports: {}};
        runInSandbox(minCode, {module: minCoexModule, exports: minCoexModule.exports, define: coexDefine});
        if (typeof minCoexModule.exports !== 'function' || minCoexModule.exports.VERSION !== pkg.version) {
            grunt.fail.fatal('hammer.min.js must populate module.exports when both CommonJS and AMD define.amd are present');
        }

        // 7. Package metadata: strict 2.x UMD/CommonJS compatibility (no ESM entry points until 3.0)
        if (pkg.sideEffects !== true) {
            grunt.fail.fatal('package.json must explicitly set "sideEffects": true');
        }
        if (pkg.module !== undefined || pkg.exports !== undefined) {
            grunt.fail.fatal('package.json must not set "module" or "exports" in 2.x');
        }

        grunt.log.ok('SSR/UMD load passed (CommonJS, AMD, CJS+AMD coexistence, minified, bare runtime, frozen window, and Web Worker).');
    });
};
