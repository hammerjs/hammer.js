import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { buildDist } from './scripts/build.mjs';
import { pointerCommands } from './tests/commands/pointer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const isVitest = Boolean(process.env.VITEST);

function getLanAddresses() {
    const addrs = [];
    for (const entries of Object.values(networkInterfaces())) {
        for (const info of entries || []) {
            if (info.family === 'IPv4' && !info.internal) {
                addrs.push(info.address);
            }
        }
    }
    return addrs;
}

function getFileSize(relPath) {
    const abs = path.join(__dirname, relPath);
    return existsSync(abs) ? statSync(abs).size : 0;
}

function manualTestServerPlugin() {
    const srcDir = path.join(__dirname, 'src') + path.sep;
    const manualDir = path.join(__dirname, 'tests', 'manual');
    let builtAt = null;
    let rebuildTimer = null;

    function rebuild() {
        buildDist();
        builtAt = new Date().toISOString();
    }

    return {
        name: 'hammer-manual-test-server',
        apply: 'serve',
        configureServer(server) {
            rebuild();

            const scheduleRebuild = (file) => {
                if (!path.resolve(file).startsWith(srcDir)) {
                    return;
                }
                clearTimeout(rebuildTimer);
                rebuildTimer = setTimeout(() => {
                    try {
                        rebuild();
                        server.ws.send({ type: 'full-reload', path: '*' });
                    } catch (err) {
                        server.config.logger.error(`[hammer] rebuild failed: ${err.message}`);
                    }
                }, 80);
            };

            server.watcher.on('change', scheduleRebuild);
            server.watcher.on('add', scheduleRebuild);
            server.watcher.on('unlink', scheduleRebuild);

            server.httpServer?.once('close', () => {
                clearTimeout(rebuildTimer);
            });

            server.httpServer?.once('listening', () => {
                const addr = server.httpServer.address();
                if (addr && typeof addr === 'object') {
                    const port = addr.port;
                    const lines = [`  ➜  Manual tests (local):   http://localhost:${port}/tests/manual/`];
                    for (const ip of getLanAddresses()) {
                        lines.push(`  ➜  Manual tests (mobile):  http://${ip}:${port}/tests/manual/`);
                    }
                    server.config.logger.info(`\n${lines.join('\n')}\n`);
                }
            });

            server.middlewares.use((req, res, next) => {
                const rawUrl = req.url || '/';
                const qIndex = rawUrl.indexOf('?');
                const pathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
                const search = qIndex === -1 ? '' : rawUrl.slice(qIndex);

                if (pathname === '/favicon.ico') {
                    res.statusCode = 204;
                    res.end();
                    return;
                }

                if (pathname === '/' || pathname === '/manual' || pathname === '/manual/' || pathname === '/tests/manual') {
                    res.statusCode = 302;
                    res.setHeader('Location', `/tests/manual/${search}`);
                    res.end();
                    return;
                }

                if (pathname === '/api/manual-info') {
                    if (req.method !== 'GET' && req.method !== 'HEAD') {
                        res.statusCode = 405;
                        res.setHeader('Allow', 'GET, HEAD');
                        res.end();
                        return;
                    }
                    const pages = readdirSync(manualDir)
                        .filter((name) => name.endsWith('.html') && name !== 'index.html')
                        .sort();
                    const payload = JSON.stringify({
                        name: pkg.name,
                        version: pkg.version,
                        builtAt,
                        bundles: {
                            dev: getFileSize('hammer.js'),
                            esm: getFileSize('hammer.mjs'),
                            min: getFileSize('hammer.min.js'),
                            map: getFileSize('hammer.min.js.map'),
                            'esm-min': getFileSize('hammer.min.mjs'),
                            esmMap: getFileSize('hammer.min.mjs.map'),
                        },
                        pages,
                    });
                    res.setHeader('Content-Type', 'application/json; charset=utf-8');
                    res.setHeader('Cache-Control', 'no-store');
                    res.end(req.method === 'HEAD' ? undefined : payload);
                    return;
                }

                if (
                    pathname === '/hammer.js' ||
                    pathname === '/hammer.mjs' ||
                    pathname === '/hammer.node.mjs' ||
                    pathname === '/hammer.min.js' ||
                    pathname === '/hammer.min.js.map' ||
                    pathname === '/hammer.min.mjs' ||
                    pathname === '/hammer.min.mjs.map' ||
                    pathname.startsWith('/tests/manual/')
                ) {
                    res.setHeader('Cache-Control', 'no-store');
                }

                next();
            });
        },
    };
}

const defaultBrowsers = process.env.CI ? 'chromium,firefox,webkit' : 'chromium';
const rawBrowsers = process.env.VITEST_BROWSERS || defaultBrowsers;
const validBrowsers = new Set(['chromium', 'firefox', 'webkit']);
const browserMatrix = rawBrowsers
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);

if (browserMatrix.length === 0 || browserMatrix.some((name) => !validBrowsers.has(name))) {
    throw new Error(
        `Invalid VITEST_BROWSERS="${rawBrowsers}". Expected a comma-separated list of chromium, firefox, webkit.`,
    );
}

const chromiumLaunchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    // Full Chromium (--headless=new) avoids chrome-headless-shell
    // Chrome_ChildIOT crashes on Linux while matching real Chrome.
    : { channel: 'chromium' };

function makeBrowserInstances() {
    return browserMatrix.map((browser) => ({
        browser,
        ...(browser === 'chromium'
            ? {
                provider: playwright({
                    contextOptions: { hasTouch: true },
                    launchOptions: chromiumLaunchOptions,
                }),
            }
            : {}),
    }));
}

export default defineConfig({
    ...(!isVitest
        ? {
            plugins: [manualTestServerPlugin()],
            server: {
                port: Number(process.env.PORT) || 5173,
                strictPort: false,
            },
        }
        : {}),
    optimizeDeps: {
        include: ['fast-check'],
    },
    define: {
        __PKG_VERSION__: JSON.stringify(pkg.version),
        __FUZZ_RUNS__: JSON.stringify(Number(process.env.FUZZ_RUNS) || 0),
        __FUZZ_CDP_RUNS__: JSON.stringify(Number(process.env.FUZZ_CDP_RUNS) || 0),
        __FUZZ_SEED__: JSON.stringify((() => {
            const raw = process.env.FUZZ_SEED;
            if (raw === undefined || raw.trim() === '') {
                return null;
            }
            const parsed = Number(raw);
            if (!Number.isFinite(parsed)) {
                throw new Error(`Invalid FUZZ_SEED="${raw}". Expected a finite integer.`);
            }
            return Math.trunc(parsed);
        })()),
    },
    test: {
        coverage: {
            provider: 'v8',
            include: ['tests/build.js'],
            reporter: ['text', 'lcov'],
            thresholds: {
                statements: 96,
                branches: 95,
                functions: 98,
                lines: 96,
            },
        },
        projects: [
            {
                extends: true,
                test: {
                    name: 'node',
                    environment: 'node',
                    include: ['tests/node/**/*.test.js'],
                },
            },
            {
                extends: true,
                test: {
                    name: 'browser',
                    include: ['tests/{unit,e2e,fuzz}/**/*.test.js'],
                    setupFiles: ['tests/helpers/setup_pointer.js'],
                    // Reuse a single test iframe per browser instance: makes unit runs ~5x faster
                    // and avoids Chromium's rapid-iframe-teardown memory/crash issues (crbug/530892387).
                    isolate: false,
                    browser: {
                        enabled: true,
                        headless: true,
                        screenshotFailures: false,
                        provider: playwright({
                            contextOptions: { hasTouch: true },
                        }),
                        commands: pointerCommands,
                        instances: makeBrowserInstances(),
                    },
                },
            },
            {
                extends: true,
                test: {
                    name: 'browser-touch',
                    include: ['tests/unit/**/*.test.js'],
                    exclude: ['tests/unit/performance.test.js'],
                    setupFiles: ['tests/helpers/setup_touch.js'],
                    isolate: false,
                    browser: {
                        enabled: true,
                        headless: true,
                        screenshotFailures: false,
                        provider: playwright({
                            contextOptions: { hasTouch: true },
                        }),
                        instances: makeBrowserInstances(),
                    },
                },
            },
        ],
    },
});
