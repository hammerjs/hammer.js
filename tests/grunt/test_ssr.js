'use strict';

var vm = require('vm');

// Note: Running Node/SSR load checks as a Grunt task is a bit of an odd place
// for tests, but for now this is the easiest way to test importing Hammer in a Node
// environment (CommonJS, bare VM, frozen window, and Web Worker) without window or document.
module.exports = function(grunt) {
    grunt.registerTask('test-ssr', 'Verify hammer.js and hammer.min.js load cleanly in Node.js without window or document', function() {
        var pkg = grunt.config('pkg');

        // 1. CommonJS / Node.js SSR without window, document, navigator, or self (using built hammer.js)
        var builtCode = grunt.file.read('hammer.js');
        var cjsModule = {exports: {}};
        vm.runInNewContext(builtCode, {
            module: cjsModule,
            exports: cjsModule.exports,
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });
        if (typeof cjsModule.exports !== 'function' || typeof cjsModule.exports.Manager !== 'function' ||
            cjsModule.exports.VERSION !== pkg.version) {
            grunt.fail.fatal('SSR CommonJS load failed to export Hammer with version ' + pkg.version + ' (got ' + cjsModule.exports.VERSION + ')');
        }

        // 2. Bare runtime without window, document, navigator, or module
        vm.runInNewContext(builtCode, {
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });

        // 3. Minified hammer.min.js loads cleanly in Node SSR (CommonJS + bare) with pkg.version
        if (!grunt.file.exists('hammer.min.js')) {
            grunt.fail.fatal('hammer.min.js must be built before test-ssr');
        }
        var minCode = grunt.file.read('hammer.min.js');
        var minModule = {exports: {}};
        vm.runInNewContext(minCode, {
            module: minModule,
            exports: minModule.exports,
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });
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
        vm.runInNewContext(minCode, {
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });

        // 4. Frozen window and null window/document globals load cleanly without throwing
        var frozenWin = Object.freeze({});
        var frozenMod = {exports: {}};
        vm.runInNewContext(builtCode, {
            window: frozenWin,
            module: frozenMod,
            exports: frozenMod.exports,
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });
        if (typeof frozenMod.exports !== 'function') {
            grunt.fail.fatal('hammer.js failed to load with frozen window global');
        }
        vm.runInNewContext(builtCode, {
            window: null,
            document: null,
            navigator: null,
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });

        // 5. Web Worker runtime with `self` global (no `window`) exposes self.Hammer
        var workerSelf = {};
        vm.runInNewContext(builtCode, {
            self: workerSelf,
            setTimeout: setTimeout,
            clearTimeout: clearTimeout
        });
        if (typeof workerSelf.Hammer !== 'function') {
            grunt.fail.fatal('hammer.js must expose Hammer on self when window is undefined (Web Worker fallback)');
        }

        // 6. Package metadata: strict 2.x UMD/CommonJS compatibility (no ESM entry points until 3.0)
        if (pkg.sideEffects !== true) {
            grunt.fail.fatal('package.json must explicitly set "sideEffects": true');
        }
        if (pkg.module !== undefined || pkg.exports !== undefined) {
            grunt.fail.fatal('package.json must not set "module" or "exports" in 2.x');
        }

        grunt.log.ok('SSR load passed (CommonJS, minified, bare runtime, frozen window, and Web Worker).');
    });
};
