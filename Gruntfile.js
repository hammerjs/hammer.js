'use strict';

var terser = require('terser');

module.exports = function(grunt) {

    var srcCore = [
        'src/utils.js',
        'src/input.js',
        'src/input/pointerevent.js',
        'src/touchaction.js',
        'src/recognizer.js',
        'src/recognizers/attribute.js',
        'src/recognizers/*.js',
        'src/hammer.js',
        'src/manager.js',
        'src/expose.js'
    ];

    grunt.initConfig({
        pkg: grunt.file.readJSON('package.json'),

        usebanner: {
            taskName: {
                options: {
                    position: 'top',
                    banner:
                        '/*! <%= pkg.title || pkg.name %> - v<%= pkg.version %> - <%= grunt.template.today("yyyy-mm-dd") %>\n' +
                        ' * <%= pkg.homepage %>\n' +
                        ' *\n' +
                        ' * Copyright (c) <%= grunt.template.today("yyyy") %> Hammer.js contributors;\n' +
                        ' * Licensed under the <%= pkg.license %> license */',
                    linebreak: true
                },
                files: {
                    src: ['./hammer.js']
                }
            }
        },

        concat: {
            build: {
                src: ['src/hammer.prefix.js'].concat(srcCore, ['src/hammer.suffix.js']),
                dest: 'hammer.js'
            }
        },

        connect: {
            server: {
                options: {
                    hostname: '127.0.0.1',
                    port: 8000
                }
            }
        },

        qunit: {
            options: {
                puppeteer: {
                    args: [
                        '--no-sandbox',
                        '--disable-setuid-sandbox',
                        '--disable-background-timer-throttling',
                        '--disable-backgrounding-occluded-windows',
                        '--disable-renderer-backgrounding'
                    ]
                }
            },
            all: {
                options: {
                    urls: [
                        'http://127.0.0.1:8000/tests/unit/index.html'
                    ]
                }
            }
        },

        eslint: {
            target: [
                'hammer.js',
                'hammer.min.js',
                'src',
                'tests',
                'Gruntfile.js',
                'eslint.config.js'
            ]
        }
    });

    grunt.registerTask('string-replace', 'Replace {{PKG_VERSION}} in built bundle', function() {
        var pkg = grunt.config('pkg');
        if (grunt.file.exists('hammer.js')) {
            var content = grunt.file.read('hammer.js');
            grunt.file.write('hammer.js', content.replace(/\{\{PKG_VERSION\}\}/g, function() {
                return pkg.version;
            }));
        }
    });

    grunt.registerTask('minify', 'Minify hammer.js with Terser targeting ES2022', function() {
        var done = this.async();
        var code = grunt.file.read('hammer.js');
        terser.minify({'hammer.js': code}, {
            ecma: 2022,
            compress: {
                directives: false
            },
            format: {
                comments: /^!/
            },
            sourceMap: {
                filename: 'hammer.min.js',
                url: 'hammer.min.js.map'
            }
        }).then(function(result) {
            grunt.file.write('hammer.min.js', result.code);
            grunt.file.write('hammer.min.js.map', result.map);
            var rawKb = (Buffer.byteLength(code) / 1024).toFixed(1);
            var minKb = (Buffer.byteLength(result.code) / 1024).toFixed(1);
            grunt.log.ok('1 sourcemap created.');
            grunt.log.ok('1 file created ' + rawKb + ' kB -> ' + minKb + ' kB');
            done();
        }, function(err) {
            grunt.fail.fatal(err);
            done(false);
        });
    });

    grunt.registerTask('build-test', 'Build tests/build.js exposing internal symbols on window.$H', function() {
        var files = grunt.file.expand(srcCore);
        var body = files.map(function(filepath) {
            return grunt.file.read(filepath);
        }).join('\n');

        var names = {};
        var re = /^(?:var|let|const|function|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
        var match;
        while ((match = re.exec(body)) !== null) {
            names[match[1]] = true;
        }

        var exportsCode = Object.keys(names).map(function(name) {
            return 'if (typeof ' + name + ' !== \'undefined\') { $H.' + name + ' = ' + name + '; }';
        }).join('\n');

        var wrapped =
            '(function(window, document, exportName, undefined) {\n' +
            '\'use strict\';\n' +
            'var $H = window.$H = {};\n' +
            body + '\n' +
            'window[exportName] = Hammer;\n' +
            exportsCode + '\n' +
            '})(window, document, \'Hammer\');\n';

        grunt.file.write('tests/build.js', wrapped);
    });

    // Load Node/SSR load tests (slightly odd place to run tests via Grunt,
    // but for now the easiest way to test importing Hammer in a Node environment)
    grunt.loadTasks('tests/grunt');

    grunt.loadNpmTasks('grunt-contrib-concat');
    grunt.loadNpmTasks('grunt-contrib-connect');
    grunt.loadNpmTasks('grunt-contrib-qunit');
    grunt.loadNpmTasks('grunt-eslint');
    grunt.loadNpmTasks('grunt-banner');

    grunt.registerTask('default', ['connect:server:keepalive']);
    grunt.registerTask('dist', ['concat', 'string-replace', 'usebanner', 'minify']);
    grunt.registerTask('lint', ['dist', 'eslint']);
    grunt.registerTask('test', ['dist', 'eslint', 'test-ssr', 'build-test', 'connect:server', 'qunit', 'test-cdp-touch']);
    grunt.registerTask('build', ['test']);
};
