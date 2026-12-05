import { readFileSync } from 'node:fs';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { pointerCommands } from './tests/commands/pointer.js';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const defaultBrowsers = process.env.CI ? 'chromium,firefox,webkit' : 'chromium';
const rawBrowsers = process.env.VITEST_BROWSERS || defaultBrowsers;
const browserMatrix = rawBrowsers
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name === 'chromium' || name === 'firefox' || name === 'webkit');

if (browserMatrix.length === 0) {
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
    optimizeDeps: {
        include: ['fast-check'],
    },
    define: {
        __PKG_VERSION__: JSON.stringify(pkg.version),
        __FUZZ_RUNS__: JSON.stringify(Number(process.env.FUZZ_RUNS) || 0),
        __FUZZ_CDP_RUNS__: JSON.stringify(Number(process.env.FUZZ_CDP_RUNS) || 0),
        __FUZZ_SEED__: JSON.stringify((() => {
            if (process.env.FUZZ_SEED === undefined || process.env.FUZZ_SEED === '') {
                return null;
            }
            const parsed = Number(process.env.FUZZ_SEED);
            if (!Number.isFinite(parsed)) {
                throw new Error(`Invalid FUZZ_SEED="${process.env.FUZZ_SEED}". Expected a finite integer.`);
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
                        commands: pointerCommands,
                        instances: makeBrowserInstances(),
                    },
                },
            },
        ],
    },
});
