import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import MagicString, { Bundle } from 'magic-string';
import UglifyJS from 'uglify-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function listJs(relDir) {
    return readdirSync(path.join(rootDir, relDir))
        .filter((name) => name.endsWith('.js'))
        .sort()
        .map((name) => `${relDir}/${name}`);
}

function expandSrcCore() {
    const ordered = [
        'src/utils.js',
        'src/input.js',
        ...listJs('src/input'),
        'src/touchaction.js',
        'src/recognizer.js',
        'src/recognizers/attribute.js',
        ...listJs('src/recognizers'),
        'src/hammer.js',
        'src/manager.js',
        'src/expose.js',
    ];
    return [...new Set(ordered)];
}

function readPkg() {
    return JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
}

function readRel(relPath) {
    return readFileSync(path.join(rootDir, relPath), 'utf8');
}

function formatBanner(pkg) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return [
        `/*! ${pkg.title || pkg.name} - v${pkg.version} - ${yyyy}-${mm}-${dd}`,
        ` * ${pkg.homepage}`,
        ' *',
        ` * Copyright (c) ${yyyy} Hammer.js contributors;`,
        ` * Licensed under the ${pkg.license} license */`,
    ].join('\n');
}

function formatKb(bytes) {
    return `${(bytes / 1024).toFixed(2)} kB`;
}

const INTERNAL_PROPS = [
    'appliedNative',
    'baseRotation',
    'baseScale',
    'domHandler',
    'firstMultiple',
    'lastEv',
    'lastTouches',
    'offsetDelta',
    'oldCssProps',
    'oldTouchAction',
    'oldTouchActionPriority',
    'pCenter',
    'pTime',
    'prevDelta',
    'startAngle',
    'startDist',
    'started',
    'targetIds',
    'velocitySamples',
];

const INTERNAL_PROP_REGEX = new RegExp(`^(_.*|${INTERNAL_PROPS.join('|')})$`);

export function buildDist() {
    const pkg = readPkg();
    const files = ['src/hammer.prefix.js', ...expandSrcCore(), 'src/hammer.suffix.js'];
    const raw = files.map(readRel).join('\n');
    const versioned = raw.replace(/\{\{PKG_VERSION\}\}/g, () => pkg.version);
    const built = `${formatBanner(pkg)}\n${versioned}`;

    writeFileSync(path.join(rootDir, 'hammer.js'), built, 'utf8');

    const result = UglifyJS.minify(
        { 'hammer.js': built },
        {
            compress: {
                arrows: false,
                directives: false,
                passes: 2,
            },
            mangle: {
                properties: {
                    // Preserve `_super` (public Hammer.inherit hook) and `_timer`
                    // (read by tests/ios/harness_client.js when probing hammer.min.js quiescence).
                    regex: INTERNAL_PROP_REGEX,
                    reserved: ['_super', '_timer'],
                    keep_quoted: true,
                },
            },
            output: {
                comments: /^!/,
            },
            sourceMap: {
                filename: 'hammer.min.js',
                url: 'hammer.min.js.map',
            },
        },
    );

    if (result.error) {
        throw result.error;
    }

    writeFileSync(path.join(rootDir, 'hammer.min.js'), result.code, 'utf8');
    writeFileSync(path.join(rootDir, 'hammer.min.js.map'), result.map, 'utf8');

    const rawBytes = Buffer.byteLength(built, 'utf8');
    const minBytes = Buffer.byteLength(result.code, 'utf8');
    const gzBytes = gzipSync(result.code).length;
    const brBytes = brotliCompressSync(result.code).length;
    console.log(
        `Built hammer.js (${formatKb(rawBytes)}) -> hammer.min.js (${formatKb(minBytes)}, gzip ${formatKb(gzBytes)}, brotli ${formatKb(brBytes)})`,
    );
}

export function buildTestBundle() {
    const pkg = readPkg();
    const bundle = new Bundle({ separator: '\n' });
    for (const relPath of expandSrcCore()) {
        const s = new MagicString(readRel(relPath));
        s.replaceAll('{{PKG_VERSION}}', () => pkg.version);
        if (relPath === 'src/utils.js') {
            s.replace(/^var now = Date\.now;$/m, 'var now = function() { return Date.now(); };');
        }
        bundle.addSource({ filename: `../${relPath}`, content: s });
    }

    const body = bundle.toString();
    const names = new Set();
    const re = /^(?:var|function)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
    let match;
    while ((match = re.exec(body)) !== null) {
        names.add(match[1]);
    }

    const exportsCode = [...names]
        .map((name) => `if (typeof ${name} !== 'undefined') { $H.${name} = ${name}; }`)
        .join('\n');

    bundle
        .prepend(
            '(function(window, document, exportName, undefined) {\n' +
            '\'use strict\';\n' +
            'var $H = window.$H = {};\n',
        )
        .append(
            '\nwindow[exportName] = Hammer;\n' +
            `${exportsCode}\n` +
            '})(window, document, \'Hammer\');\n' +
            '//# sourceMappingURL=build.js.map\n',
        );

    const map = bundle.generateMap({ file: 'build.js', includeContent: true });
    writeFileSync(path.join(rootDir, 'tests', 'build.js'), bundle.toString(), 'utf8');
    writeFileSync(path.join(rootDir, 'tests', 'build.js.map'), map.toString(), 'utf8');
}

const args = new Set(process.argv.slice(2));
if (args.has('--test-only')) {
    buildTestBundle();
} else if (args.has('--all') || args.has('--test')) {
    buildDist();
    buildTestBundle();
} else {
    buildDist();
}
