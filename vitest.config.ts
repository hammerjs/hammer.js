import { readFileSync } from 'node:fs';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { pointerCommands } from './tests/commands/pointer.ts';

const pkg = JSON.parse(
    readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

const defaultBrowsers = process.env.CI ? 'chromium,firefox,webkit' : 'chromium';
const rawBrowsers = process.env.VITEST_BROWSERS || defaultBrowsers;
const browserMatrix = rawBrowsers
    .split(',')
    .map((name) => name.trim())
    .filter((name): name is 'chromium' | 'firefox' | 'webkit' =>
        name === 'chromium' || name === 'firefox' || name === 'webkit',
    );

if (browserMatrix.length === 0) {
    throw new Error(
        `Invalid VITEST_BROWSERS="${rawBrowsers}". Expected a comma-separated list of chromium, firefox, webkit.`,
    );
}

export default defineConfig({
    define: {
        __PKG_VERSION__: JSON.stringify(pkg.version),
        __FUZZ_RUNS__: JSON.stringify(Number(process.env.FUZZ_RUNS) || 0),
        __FUZZ_CDP_RUNS__: JSON.stringify(Number(process.env.FUZZ_CDP_RUNS) || 0),
        __FUZZ_SEED__: JSON.stringify(
            process.env.FUZZ_SEED !== undefined && process.env.FUZZ_SEED !== ''
                ? Number(process.env.FUZZ_SEED)
                : null,
        ),
    },
    test: {
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            // src/global.ts is an opt-in IIFE entry point verified via built dist/hammer.global.min.js
            // in tests/node/package.test.ts and tests/e2e/real-pointer.test.ts.
            exclude: ['src/**/*.d.ts', 'src/global.ts'],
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
                    include: ['tests/node/**/*.test.ts'],
                },
            },
            {
                extends: true,
                test: {
                    name: 'browser',
                    include: ['tests/{unit,e2e,fuzz}/**/*.test.ts'],
                    // Reuse a single test iframe per browser instance: makes unit runs ~5x faster
                    // and avoids Chromium's rapid-iframe-teardown memory/crash issues (crbug/530892387).
                    isolate: false,
                    browser: {
                        enabled: true,
                        headless: true,
                        screenshotFailures: false,
                        provider: playwright({
                            contextOptions: {
                                hasTouch: true,
                            },
                        }),
                        commands: pointerCommands,
                        instances: browserMatrix.map((browser) => ({
                            browser,
                            ...(browser === 'chromium'
                                ? {
                                    provider: playwright({
                                        contextOptions: { hasTouch: true },
                                        // Full Chromium (--headless=new) avoids chrome-headless-shell
                                        // Chrome_ChildIOT crashes on Linux while matching real Chrome.
                                        launchOptions: { channel: 'chromium' },
                                    }),
                                }
                                : {}),
                        })),
                    },
                },
            },
        ],
    },
});
