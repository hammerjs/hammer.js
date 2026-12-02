import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        name: 'ios-safari',
        environment: 'node',
        include: ['tests/ios/**/*.test.ts'],
        testTimeout: 180_000,
        hookTimeout: 480_000,
        fileParallelism: false,
    },
});
