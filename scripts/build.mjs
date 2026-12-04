import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import UglifyJS from 'uglify-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const VLQ_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeVlq(value) {
    let vlq = value < 0 ? ((-value) << 1) + 1 : value << 1;
    let out = '';
    do {
        let digit = vlq & 31;
        vlq >>>= 5;
        if (vlq > 0) {
            digit |= 32;
        }
        out += VLQ_CHARS[digit];
    } while (vlq > 0);
    return out;
}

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
    console.log(
        `Built hammer.js (${formatKb(rawBytes)}) -> hammer.min.js (${formatKb(minBytes)}, gzip ${formatKb(gzBytes)})`,
    );
}

export function buildTestBundle() {
    const pkg = readPkg();
    const files = expandSrcCore();
    const contents = files.map(readRel);
    const body = contents
        .join('\n')
        .replace(/\{\{PKG_VERSION\}\}/g, () => pkg.version)
        .replace(/^var now = Date\.now;$/m, 'var now = function() { return Date.now(); };');

    const names = new Set();
    const re = /^(?:var|function)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
    let match;
    while ((match = re.exec(body)) !== null) {
        names.add(match[1]);
    }

    const exportsCode = [...names]
        .map((name) => `if (typeof ${name} !== 'undefined') { $H.${name} = ${name}; }`)
        .join('\n');

    const headerLines = [
        '(function(window, document, exportName, undefined) {',
        '\'use strict\';',
        'var $H = window.$H = {};',
    ];
    const footerLines = [
        'window[exportName] = Hammer;',
        ...exportsCode.split('\n'),
        '})(window, document, \'Hammer\');',
        '//# sourceMappingURL=build.js.map',
        '',
    ];

    const wrapped = `${headerLines.join('\n')}\n${body}\n${footerLines.join('\n')}`;

    // 1:1 line-level VLQ source map so V8 coverage maps tests/build.js back to src/**/*.js.
    const mappingLines = headerLines.map(() => '');
    let prevSrcIdx = 0;
    let prevSrcLine = 0;
    const prevSrcCol = 0;
    for (let srcIdx = 0; srcIdx < files.length; srcIdx++) {
        const lineCount = contents[srcIdx].split('\n').length;
        for (let lineIdx = 0; lineIdx < lineCount; lineIdx++) {
            mappingLines.push(
                encodeVlq(0) +
                encodeVlq(srcIdx - prevSrcIdx) +
                encodeVlq(lineIdx - prevSrcLine) +
                encodeVlq(0 - prevSrcCol),
            );
            prevSrcIdx = srcIdx;
            prevSrcLine = lineIdx;
        }
    }
    for (let i = 0; i < footerLines.length; i++) {
        mappingLines.push('');
    }

    const sourceMap = {
        version: 3,
        file: 'build.js',
        sources: files.map((relPath) => `../${relPath}`),
        sourcesContent: contents,
        names: [],
        mappings: mappingLines.join(';'),
    };

    writeFileSync(path.join(rootDir, 'tests', 'build.js'), wrapped, 'utf8');
    writeFileSync(path.join(rootDir, 'tests', 'build.js.map'), JSON.stringify(sourceMap), 'utf8');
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
