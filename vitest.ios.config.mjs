import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        name: 'ios-safari',
        environment: 'node',
        include: ['tests/ios/**/*.test.js'],
        testTimeout: 180_000,
        hookTimeout: 480_000,
        fileParallelism: false,
    },
});
