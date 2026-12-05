'use strict';

var browserGlobals = {
    window: 'readonly',
    self: 'readonly',
    document: 'readonly',
    navigator: 'readonly',
    console: 'readonly',
    performance: 'readonly',
    requestAnimationFrame: 'readonly',
    cancelAnimationFrame: 'readonly',
    getComputedStyle: 'readonly',
    fetch: 'readonly',
    URL: 'readonly',
    setTimeout: 'readonly',
    clearTimeout: 'readonly',
    setInterval: 'readonly',
    clearInterval: 'readonly',
    HTMLElement: 'readonly',
    HTMLDivElement: 'readonly',
    Element: 'readonly',
    Node: 'readonly',
    Event: 'readonly',
    EventTarget: 'readonly',
    CustomEvent: 'readonly',
    FocusEvent: 'readonly',
    MouseEvent: 'readonly',
    TouchEvent: 'readonly',
    Touch: 'readonly',
    PointerEvent: 'readonly',
    MSPointerEvent: 'readonly',
    DocumentTouch: 'readonly',
    CSS: 'readonly',
    ShadowRoot: 'readonly',
    MutationObserver: 'readonly',
    DOMRect: 'readonly',
    DOMException: 'readonly',
    SVGElement: 'readonly'
};

var umdGlobals = {
    window: 'readonly',
    self: 'readonly',
    document: 'readonly',
    navigator: 'readonly',
    console: 'readonly',
    setTimeout: 'readonly',
    clearTimeout: 'readonly',
    setInterval: 'readonly',
    clearInterval: 'readonly',
    HTMLElement: 'readonly',
    Element: 'readonly',
    Node: 'readonly',
    Event: 'readonly',
    CustomEvent: 'readonly',
    MouseEvent: 'readonly',
    TouchEvent: 'readonly',
    PointerEvent: 'readonly',
    MSPointerEvent: 'readonly',
    DocumentTouch: 'readonly',
    define: 'readonly',
    module: 'readonly',
    exports: 'readonly'
};

var nodeGlobals = {
    module: 'readonly',
    exports: 'readonly',
    require: 'readonly',
    process: 'readonly',
    __dirname: 'readonly',
    __filename: 'readonly',
    console: 'readonly',
    Buffer: 'readonly',
    URL: 'readonly',
    fetch: 'readonly',
    AbortController: 'readonly',
    AbortSignal: 'readonly',
    setTimeout: 'readonly',
    clearTimeout: 'readonly',
    setInterval: 'readonly',
    clearInterval: 'readonly'
};

var commonRules = {
    'curly': ['error', 'all'],
    'camelcase': ['error', {properties: 'never'}],
    'new-cap': ['error', {capIsNew: false}],
    'no-cond-assign': ['error', 'except-parens'],
    'no-constant-condition': 'error',
    'no-debugger': 'error',
    'no-dupe-args': 'error',
    'no-dupe-keys': 'error',
    'no-duplicate-case': 'error',
    'no-empty': ['error', {allowEmptyCatch: true}],
    'no-ex-assign': 'error',
    'no-extend-native': 'error',
    'no-func-assign': 'error',
    'no-irregular-whitespace': 'error',
    'no-mixed-spaces-and-tabs': 'error',
    'no-multi-str': 'error',
    'no-obj-calls': 'error',
    'no-redeclare': 'error',
    'no-sparse-arrays': 'error',
    'no-trailing-spaces': 'error',
    'no-unreachable': 'error',
    'no-unsafe-negation': 'error',
    'quotes': ['error', 'single', {avoidEscape: true}],
    'semi': ['error', 'always'],
    'use-isnan': 'error',
    'valid-typeof': 'error'
};

module.exports = [
    {
        ignores: [
            'node_modules/**',
            'coverage/**',
            'ios-artifacts/**',
            'src/hammer.prefix.js',
            'src/hammer.suffix.js',
            'tests/build.js',
            'tests/build.js.map'
        ]
    },
    {
        files: ['hammer.min.js'],
        languageOptions: {
            ecmaVersion: 5,
            sourceType: 'script',
            globals: umdGlobals
        },
        rules: {
            'no-undef': 'error',
            'strict': ['error', 'function']
        }
    },
    {
        files: ['hammer.js'],
        languageOptions: {
            ecmaVersion: 5,
            sourceType: 'script',
            globals: umdGlobals
        },
        rules: Object.assign({}, commonRules, {
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}],
            'strict': ['error', 'function']
        })
    },
    {
        files: ['hammer.mjs', 'hammer.node.mjs'],
        languageOptions: {
            ecmaVersion: 2015,
            sourceType: 'module',
            globals: browserGlobals
        },
        rules: Object.assign({}, commonRules, {
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}]
        })
    },
    {
        files: ['hammer.min.mjs'],
        languageOptions: {
            ecmaVersion: 2015,
            sourceType: 'module',
            globals: browserGlobals
        },
        rules: {
            'no-undef': 'error'
        }
    },
    {
        files: ['src/**/*.js'],
        languageOptions: {
            ecmaVersion: 5,
            sourceType: 'script'
        },
        rules: Object.assign({}, commonRules, {
            'eol-last': ['error', 'always']
        })
    },
    {
        files: ['eslint.config.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'commonjs',
            globals: nodeGlobals
        },
        rules: Object.assign({}, commonRules, {
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'after-used', caughtErrors: 'none'}],
            'strict': ['error', 'safe']
        })
    },
    {
        files: ['scripts/**/*.mjs', 'vitest*.mjs', 'tests/commands/**/*.js', 'tests/node/**/*.js', 'tests/ios/**/*.js'],
        ignores: ['tests/ios/harness_client.js'],
        languageOptions: {
            ecmaVersion: 2024,
            sourceType: 'module',
            globals: nodeGlobals
        },
        rules: Object.assign({}, commonRules, {
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none'}]
        })
    },
    {
        files: ['tests/manual/assets/*.js', 'tests/ios/harness_client.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: Object.assign({}, browserGlobals, {
                Hammer: 'readonly',
                URLSearchParams: 'readonly',
                localStorage: 'readonly',
                ResizeObserver: 'readonly',
                devicePixelRatio: 'readonly'
            })
        },
        rules: Object.assign({}, commonRules, {
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}]
        })
    },
    {
        files: ['tests/helpers/**/*.js', 'tests/unit/**/*.js', 'tests/e2e/**/*.js', 'tests/fuzz/**/*.js'],
        languageOptions: {
            ecmaVersion: 2024,
            sourceType: 'module',
            globals: Object.assign({}, browserGlobals, {
                Hammer: 'readonly',
                $H: 'readonly',
                __PKG_VERSION__: 'readonly',
                __FUZZ_RUNS__: 'readonly',
                __FUZZ_CDP_RUNS__: 'readonly',
                __FUZZ_SEED__: 'readonly'
            })
        },
        rules: Object.assign({}, commonRules, {
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none'}]
        })
    }
];
