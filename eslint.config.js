'use strict';

const browserGlobals = {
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
    PointerEvent: 'readonly',
    FocusEvent: 'readonly'
};

const umdGlobals = {
    ...browserGlobals,
    define: 'readonly',
    module: 'readonly',
    exports: 'readonly'
};

const nodeGlobals = {
    module: 'readonly',
    exports: 'readonly',
    require: 'readonly',
    process: 'readonly',
    __dirname: 'readonly',
    __filename: 'readonly',
    console: 'readonly',
    Buffer: 'readonly',
    setTimeout: 'readonly',
    clearTimeout: 'readonly',
    global: 'readonly'
};

const commonRules = {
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
            'src/hammer.prefix.js',
            'src/hammer.suffix.js',
            'tests/build.js'
        ]
    },
    {
        files: ['hammer.min.js'],
        languageOptions: {
            ecmaVersion: 2022,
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
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: umdGlobals
        },
        rules: {
            ...commonRules,
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}],
            'no-var': 'error',
            'prefer-const': 'error',
            'strict': ['error', 'function']
        }
    },
    {
        files: ['src/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script'
        },
        rules: {
            ...commonRules,
            'eol-last': ['error', 'always'],
            'no-var': 'error',
            'prefer-const': 'error'
        }
    },
    {
        files: ['Gruntfile.js', 'eslint.config.js', 'tests/grunt/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'commonjs',
            globals: nodeGlobals
        },
        rules: {
            ...commonRules,
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'after-used', caughtErrors: 'none'}],
            'no-var': 'error',
            'prefer-const': 'error',
            'strict': ['error', 'safe']
        }
    },
    {
        files: ['tests/simulator.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: browserGlobals
        },
        rules: {
            ...commonRules,
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'after-used', caughtErrors: 'none'}],
            'no-var': 'error',
            'prefer-const': 'error',
            'strict': ['error', 'function']
        }
    },
    {
        files: ['tests/unit/utils.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: browserGlobals
        },
        rules: {
            ...commonRules,
            'eol-last': ['error', 'always'],
            'no-undef': 'error'
        }
    },
    {
        files: ['tests/unit/**/*.js'],
        ignores: ['tests/unit/utils.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: {
                ...browserGlobals,
                QUnit: 'readonly',
                Hammer: 'readonly',
                $H: 'readonly',
                Simulator: 'readonly',
                utils: 'readonly'
            }
        },
        rules: {
            ...commonRules,
            'eol-last': ['error', 'always'],
            'no-undef': 'error',
            'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}]
        }
    }
];
