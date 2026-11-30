import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { build } from 'tsdown';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
};

function startStaticServer(dir) {
    return new Promise((resolve, reject) => {
        const server = http.createServer(async (req, res) => {
            try {
                const url = new URL(req.url || '/', 'http://127.0.0.1');
                const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
                const filePath = path.resolve(dir, relPath);
                if (!filePath.startsWith(dir + path.sep) && filePath !== dir) {
                    res.writeHead(403);
                    res.end('Forbidden');
                    return;
                }
                const info = await stat(filePath);
                if (!info.isFile()) {
                    res.writeHead(404);
                    res.end('Not Found');
                    return;
                }
                const ext = path.extname(filePath);
                res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
                res.end(readFileSync(filePath));
            } catch {
                res.writeHead(404);
                res.end('Not Found');
            }
        });
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, port: addr.port });
        });
    });
}

// 1. Build test-only bundle tests/build.js exposing Hammer and $H internals
await build({
    config: false,
    entry: { build: path.join(rootDir, 'src/test-internals.ts') },
    outDir: path.join(rootDir, 'tests'),
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    outputOptions: { entryFileNames: '[name].js' },
    clean: false,
    dts: false,
    sourcemap: false,
    logLevel: 'silent',
    define: {
        __PKG_VERSION__: JSON.stringify(pkg.version),
    },
});

// 2. Serve repo root and run tests/unit/index.html in headless Chromium via Puppeteer
const { server, port } = await startStaticServer(rootDir);

const launchOpts = {
    headless: 'new',
    args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
    ],
};
if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
}

const browser = await puppeteer.launch(launchOpts);
const pageErrors = [];

try {
    const page = await browser.newPage();
    page.on('pageerror', (err) => {
        pageErrors.push(err.stack || err.message);
    });

    // Race-free QUnit hook: intercept window.QUnit assignment before QUnit starts
    await page.evaluateOnNewDocument(() => {
        const failures = [];
        let qunitRef;
        let doneResolve;
        window.__qunitDonePromise = new Promise((resolve) => {
            doneResolve = resolve;
        });

        Object.defineProperty(window, 'QUnit', {
            configurable: true,
            enumerable: true,
            get() {
                return qunitRef;
            },
            set(value) {
                qunitRef = value;
                if (value && typeof value.done === 'function') {
                    value.log((details) => {
                        if (!details.result) {
                            failures.push({
                                module: details.module,
                                name: details.name,
                                message: details.message,
                                expected: details.expected,
                                actual: details.actual,
                                source: details.source,
                            });
                        }
                    });
                    value.done((summary) => {
                        doneResolve({ ...summary, failures });
                    });
                }
            },
        });
    });

    await page.goto(`http://127.0.0.1:${port}/tests/unit/index.html`, {
        waitUntil: 'domcontentloaded',
    });

    const result = await page.evaluate(() => window.__qunitDonePromise);

    if (result.failures.length > 0) {
        for (const f of result.failures) {
            console.error(
                `FAIL: ${f.module} > ${f.name}: ${f.message || ''}\n  expected: ${JSON.stringify(f.expected)}\n  actual:   ${JSON.stringify(f.actual)}${f.source ? `\n  ${f.source}` : ''}`,
            );
        }
    }
    if (pageErrors.length > 0) {
        for (const err of pageErrors) {
            console.error(`PAGE ERROR: ${err}`);
        }
    }

    if (result.failed > 0 || result.total === 0 || pageErrors.length > 0) {
        console.error(
            `QUnit failed: ${result.passed}/${result.total} assertions passed, ${result.failed} failed, ${pageErrors.length} page errors (${result.runtime}ms)`,
        );
        process.exitCode = 1;
    } else {
        console.log(
            `OK: QUnit passed (${result.passed}/${result.total} assertions across tests/unit/index.html in ${result.runtime}ms)`,
        );
    }
} finally {
    await browser.close();
    server.close();
}
