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
    "import type { AttrRecognizer, HammerFactory, Manager, Pan, Pinch, Press, Recognizer, RecognizerEvent, Rotate, Swipe, Tap } from './index.js';",
    '',
    'export interface HammerGlobal extends HammerFactory {',
    '    VERSION: string;',
    '    Manager: typeof Manager;',
    '    RecognizerEvent: typeof RecognizerEvent;',
    '    Recognizer: typeof Recognizer;',
    '    AttrRecognizer: typeof AttrRecognizer;',
    '    Pan: typeof Pan;',
    '    Pinch: typeof Pinch;',
    '    Press: typeof Press;',
    '    Rotate: typeof Rotate;',
    '    Swipe: typeof Swipe;',
    '    Tap: typeof Tap;',
    '}',
    '',
    'declare global {',
    '    interface Window {',
    '        Hammer: HammerGlobal;',
    '    }',
    '    var Hammer: HammerGlobal;',
    '}',
    '',
    'export {};',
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
