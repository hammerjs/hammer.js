import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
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
        'src/velocity.js',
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
    return readFileSync(path.join(rootDir, relPath), 'utf8').replace(/\r\n/g, '\n');
}

function resolveBuildDate() {
    const raw = process.env.SOURCE_DATE_EPOCH;
    if (raw === undefined || raw === '') {
        return new Date();
    }
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
        throw new Error(`Invalid SOURCE_DATE_EPOCH="${raw}". Expected a non-negative integer (seconds since Unix epoch).`);
    }
    const date = new Date(Number(trimmed) * 1000);
    if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid SOURCE_DATE_EPOCH="${raw}". Timestamp out of Date range.`);
    }
    return date;
}

export function formatBanner(pkg) {
    const now = resolveBuildDate();
    const yyyy = now.getUTCFullYear();
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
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

function extractExposeKeys(builtUmdCode) {
    const mod = { exports: {} };
    vm.runInNewContext(builtUmdCode, {
        module: mod,
        exports: mod.exports,
        setTimeout,
        clearTimeout,
    });
    if (typeof mod.exports !== 'function') {
        throw new Error('Built hammer.js did not export the Hammer constructor');
    }
    const keys = Object.keys(mod.exports);
    if (keys.length === 0) {
        throw new Error('No public export keys found on built Hammer constructor');
    }
    const identRe = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
    const reserved = new Set([
        'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
        'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
        'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package',
        'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw',
        'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
    ]);
    for (const key of keys) {
        if (!identRe.test(key) || reserved.has(key)) {
            throw new Error(`Invalid ESM export identifier on Hammer: "${key}"`);
        }
    }
    return keys;
}

function minifyBundle(srcName, srcCode, outName, isModule) {
    const mapName = `${outName}.map`;
    const result = UglifyJS.minify(
        { [srcName]: srcCode },
        {
            ...(isModule ? { module: true } : {}),
            compress: {
                arrows: false,
                directives: false,
                passes: 2,
            },
            output: {
                comments: /^!/,
            },
            sourceMap: {
                filename: outName,
                url: mapName,
            },
        },
    );

    if (result.error) {
        throw result.error;
    }

    const codeOut = result.code.endsWith('\n') ? result.code : `${result.code}\n`;
    const mapOut = result.map.endsWith('\n') ? result.map : `${result.map}\n`;
    writeFileSync(path.join(rootDir, outName), codeOut, 'utf8');
    writeFileSync(path.join(rootDir, mapName), mapOut, 'utf8');

    const minBytes = Buffer.byteLength(codeOut, 'utf8');
    const gzBytes = gzipSync(codeOut).length;
    const brBytes = brotliCompressSync(codeOut).length;
    return `${outName} (${formatKb(minBytes)}, gzip ${formatKb(gzBytes)}, brotli ${formatKb(brBytes)})`;
}

export function buildDist() {
    const pkg = readPkg();
    const banner = formatBanner(pkg);
    const coreFiles = ['src/types.js', ...expandSrcCore()];
    const core = coreFiles.map(readRel).join('\n').replace(/\{\{PKG_VERSION\}\}/g, () => pkg.version);

    const built = `${banner}\n${readRel('src/hammer.prefix.js')}\n${core}\n${readRel('src/hammer.suffix.js')}`;
    writeFileSync(path.join(rootDir, 'hammer.js'), built, 'utf8');

    const exportLines = extractExposeKeys(built)
        .map((key) => `export const ${key} = Hammer.${key};`)
        .join('\n');
    const esmBuilt = [
        banner,
        'const Hammer = (function(window, document, exportName, undefined) {',
        core,
        '// Preserve 2.x side-effect global for `import \'hammerjs\'` consumers',
        'try {',
        '    window[exportName] = Hammer;',
        '} catch (e) {}',
        '',
        'return Hammer;',
        '})((typeof window !== \'undefined\' && window) ? window : ((typeof self !== \'undefined\' && self) ? self : {}), (typeof document !== \'undefined\' && document) ? document : {}, \'Hammer\');',
        '',
        exportLines,
        'export default Hammer;',
        '',
    ].join('\n');
    writeFileSync(path.join(rootDir, 'hammer.mjs'), esmBuilt, 'utf8');

    const nodeEsmBuilt = [
        banner,
        'import Hammer from \'./hammer.js\';',
        '',
        exportLines,
        'export default Hammer;',
        '',
    ].join('\n');
    writeFileSync(path.join(rootDir, 'hammer.node.mjs'), nodeEsmBuilt, 'utf8');

    const minSummary = minifyBundle('hammer.js', built, 'hammer.min.js', false);
    const minEsmSummary = minifyBundle('hammer.mjs', esmBuilt, 'hammer.min.mjs', true);

    const rawBytes = Buffer.byteLength(built, 'utf8');
    const esmBytes = Buffer.byteLength(esmBuilt, 'utf8');
    const nodeEsmBytes = Buffer.byteLength(nodeEsmBuilt, 'utf8');
    console.log(`Built hammer.js (${formatKb(rawBytes)}) -> ${minSummary}`);
    console.log(`Built hammer.mjs (${formatKb(esmBytes)}) -> ${minEsmSummary}`);
    console.log(`Built hammer.node.mjs (${formatKb(nodeEsmBytes)})`);
}

export function buildTestBundle() {
    const pkg = readPkg();
    const bundle = new Bundle({ separator: '\n' });
    for (const relPath of expandSrcCore()) {
        const s = new MagicString(readRel(relPath));
        s.replaceAll('{{PKG_VERSION}}', () => pkg.version);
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

function safeRealpath(filePath) {
    try {
        return realpathSync(filePath);
    } catch {
        return path.resolve(filePath);
    }
}

const isDirectRun = process.argv[1] && safeRealpath(process.argv[1]) === safeRealpath(fileURLToPath(import.meta.url));
if (isDirectRun) {
    const args = new Set(process.argv.slice(2));
    if (args.has('--test-only')) {
        buildTestBundle();
    } else if (args.has('--all') || args.has('--test')) {
        buildDist();
        buildTestBundle();
    } else {
        buildDist();
    }
}
