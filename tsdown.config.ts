import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'tsdown';

interface PackageJson {
    name: string;
    title?: string;
    version: string;
    homepage?: string;
    license?: string;
}

const pkg = JSON.parse(
    readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as PackageJson;

const banner = [
    `/*! ${pkg.title || pkg.name} - v${pkg.version}`,
    ` * ${pkg.homepage || ''}`,
    ' *',
    ' * Copyright (c) Hammer.js contributors;',
    ` * Licensed under the ${pkg.license || 'MIT'} license */`,
].join('\n');

const globalDts = [
    "import type { SimpleRecognizer, Hammer, Manager, Pan, Pinch, PointerFilter, Press, QuickScale, Recognizer, Rotate, Swipe, Tap } from './index.js';",
    '',
    'export type HammerGlobal = typeof Hammer & {',
    '    readonly VERSION: string;',
    '    readonly Manager: typeof Manager;',
    '    readonly defaultPointerFilter: PointerFilter;',
    '    readonly Recognizer: typeof Recognizer;',
    '    readonly SimpleRecognizer: typeof SimpleRecognizer;',
    '    readonly Pan: typeof Pan;',
    '    readonly Pinch: typeof Pinch;',
    '    readonly Press: typeof Press;',
    '    readonly QuickScale: typeof QuickScale;',
    '    readonly Rotate: typeof Rotate;',
    '    readonly Swipe: typeof Swipe;',
    '    readonly Tap: typeof Tap;',
    '};',
    '',
    'declare global {',
    '    interface Window {',
    '        Hammer: HammerGlobal;',
    '    }',
    '    var Hammer: HammerGlobal;',
    '}',
    '',
].join('\n');

const shared = {
    platform: 'browser' as const,
    target: 'es2022',
    sourcemap: true,
    fixedExtension: false,
    define: {
        __PKG_VERSION__: JSON.stringify(pkg.version),
    },
    banner: {
        js: banner,
    },
    report: {
        brotli: true,
    },
};

export default defineConfig([
    {
        ...shared,
        entry: { index: 'src/index.ts' },
        format: 'esm',
        dts: true,
        clean: true,
    },
    {
        ...shared,
        entry: { 'hammer.global': 'src/global.ts' },
        format: 'iife',
        outputOptions: { entryFileNames: '[name].js' },
        dts: false,
        clean: false,
    },
    {
        ...shared,
        entry: { 'hammer.global.min': 'src/global.ts' },
        format: 'iife',
        outputOptions: { entryFileNames: '[name].js' },
        dts: false,
        minify: true,
        clean: false,
        onSuccess() {
            writeFileSync(new URL('./dist/hammer.global.d.ts', import.meta.url), globalDts, 'utf8');
        },
    },
]);
