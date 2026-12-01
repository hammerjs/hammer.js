#!/usr/bin/env node
/**
 * Diff-scoped quality floor guard.
 *
 * Scans added lines in the current git diff (against HEAD by default, or `--base <ref>`)
 * to prevent quietly weakening the quality bar defined in CONSTRAINTS.md:
 * - No new `@ts-ignore`, `@ts-nocheck`, `oxlint-disable`, `eslint-disable`, or coverage ignores
 * - No new disabled/focused tests (`.skip`, `.only`, `.todo`, `xit`, `fit`, ...)
 * - No new empty catch blocks or `Not implemented` stubs
 * - No silent weakening of CONSTRAINTS.md or .oxlintrc.json (override with ALLOW_CONSTRAINT_CHANGE=1)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const baseIndex = args.indexOf('--base');
const baseRef = baseIndex >= 0 ? args[baseIndex + 1] : null;
const allowConstraintChange = process.env.ALLOW_CONSTRAINT_CHANGE === '1';

function runGit(gitArgs) {
    return execFileSync('git', gitArgs, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
}

function collectDiffText() {
    if (baseRef) {
        return runGit(['diff', '--unified=0', '--no-color', `${baseRef}...HEAD`]);
    }
    const tracked = runGit(['diff', '--unified=0', '--no-color', 'HEAD']);
    const untrackedRaw = runGit(['ls-files', '--others', '--exclude-standard']);
    let extra = '';
    for (const rel of untrackedRaw.split('\n').filter(Boolean)) {
        if (!/^(?:src|tests|scripts)\//.test(rel) && rel !== 'CONSTRAINTS.md' && rel !== '.oxlintrc.json') {
            continue;
        }
        if (!existsSync(rel) || rel.endsWith('.snap')) {
            continue;
        }
        const content = readFileSync(rel, 'utf8');
        extra += `diff --git a/${rel} b/${rel}\n+++ b/${rel}\n@@ -0,0 +1,${content.split('\n').length} @@\n`;
        for (const line of content.split('\n')) {
            extra += `+${line}\n`;
        }
    }
    return tracked + '\n' + extra;
}

const SUPPRESSION_PATTERNS = [
    { name: '@ts-ignore', re: /@ts-ignore\b/ },
    { name: '@ts-nocheck', re: /@ts-nocheck\b/ },
    { name: 'oxlint-disable', re: /oxlint-disable(?:-next-line|-line)?\b/ },
    { name: 'eslint-disable', re: /eslint-disable(?:-next-line|-line)?\b/ },
    { name: 'coverage-ignore', re: /(?:v8|c8|istanbul)\s+ignore\b/ },
];

const TEST_WEAKENING_PATTERNS = [
    { name: 'disabled/focused test', re: /\b(?:describe|it|test)\.(?:skip|only|todo)\s*\(/ },
    { name: 'disabled/focused test alias', re: /\b(?:xit|xdescribe|xtest|fit|fdescribe)\s*\(/ },
];

const STUB_PATTERNS = [
    { name: 'empty catch block', re: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/ },
    { name: 'unimplemented stub', re: /throw\s+new\s+Error\s*\(\s*['"`]not\s+implemented/i },
];

const diffText = collectDiffText();
const violations = [];

let currentFile = '';
let currentLine = 0;

for (const rawLine of diffText.split('\n')) {
    if (rawLine.startsWith('+++ b/')) {
        currentFile = rawLine.slice(6);
        continue;
    }
    if (rawLine.startsWith('@@ ')) {
        const match = /\+(\d+)/.exec(rawLine);
        currentLine = match ? Number(match[1]) - 1 : 0;
        continue;
    }
    if (!rawLine.startsWith('+') || rawLine.startsWith('+++')) {
        continue;
    }
    currentLine++;
    const line = rawLine.slice(1);

    if (currentFile === 'scripts/floor-guard.mjs' || currentFile.endsWith('.snap')) {
        continue;
    }

    if (currentFile === 'CONSTRAINTS.md' && !allowConstraintChange && /\d/.test(line)) {
        violations.push(`${currentFile}:${currentLine}: modified numeric constraint (set ALLOW_CONSTRAINT_CHANGE=1 if intentional)`);
        continue;
    }

    if (currentFile === '.oxlintrc.json' && !allowConstraintChange && /"(?:off|warn)"/.test(line)) {
        if (!line.includes('no-underscore-dangle') && !line.includes('no-conditional-expect') && !line.includes('"suspicious"')) {
            violations.push(`${currentFile}:${currentLine}: relaxed lint rule severity (set ALLOW_CONSTRAINT_CHANGE=1 if intentional)`);
        }
        continue;
    }

    const isCode = /^(?:src|tests|scripts)\/.*\.[cm]?[jt]s$/.test(currentFile);
    if (!isCode) {
        continue;
    }

    const isTest = currentFile.startsWith('tests/');
    for (const rule of SUPPRESSION_PATTERNS) {
        if (rule.re.test(line)) {
            violations.push(`${currentFile}:${currentLine}: forbidden suppression (${rule.name})`);
        }
    }
    for (const rule of STUB_PATTERNS) {
        if (rule.re.test(line)) {
            violations.push(`${currentFile}:${currentLine}: forbidden stub (${rule.name})`);
        }
    }
    if (isTest) {
        for (const rule of TEST_WEAKENING_PATTERNS) {
            if (rule.re.test(line)) {
                violations.push(`${currentFile}:${currentLine}: forbidden test weakening (${rule.name})`);
            }
        }
    }
}

if (violations.length > 0) {
    console.error('Quality floor guard failed:\n');
    for (const violation of violations) {
        console.error(`  - ${violation}`);
    }
    process.exit(1);
}

console.log('Quality floor guard passed (0 violations).');
