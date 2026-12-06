import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

function extractChangeGateScript(workflowFile) {
    const fullPath = path.join(rootDir, '.github', 'workflows', workflowFile);
    const content = readFileSync(fullPath, 'utf8');
    const match = content.match(/run: \|\n([\s\S]+?)\n\n  (?:ios-safari|deep-fuzz):/);
    if (!match) {
        throw new Error(`Could not locate check-changes run script in ${workflowFile}`);
    }
    return match[1].replace(/^          /gm, '');
}

function runGate(script, workflowFile, eventName, headSha, mock = {}) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'hammer-wf-gate-'));
    try {
        const ghPath = path.join(tmpDir, 'gh');
        const ghLogPath = path.join(tmpDir, 'gh.log');
        const outPath = path.join(tmpDir, 'github_output');
        const runsJsonPath = path.join(tmpDir, 'runs.json');
        const compareJsonPath = path.join(tmpDir, 'compare.json');
        writeFileSync(outPath, '');
        writeFileSync(ghLogPath, '');
        writeFileSync(runsJsonPath, JSON.stringify(mock.runsResponse ?? { workflow_runs: [] }));
        writeFileSync(compareJsonPath, JSON.stringify(mock.compareResponse ?? { status: 'ahead', files: [] }));
        const runsExit = mock.runsExitCode ?? 0;
        const compareExit = mock.compareExitCode ?? 0;
        writeFileSync(
            ghPath,
            `#!/bin/sh
printf '%s\\n' "$*" >> "${ghLogPath}"
case "$*" in
    *"/runs?"*)
        if [ "${runsExit}" -ne 0 ]; then exit ${runsExit}; fi
        cat "${runsJsonPath}"
        exit 0
        ;;
    *"/compare/"*)
        if [ "${compareExit}" -ne 0 ]; then exit ${compareExit}; fi
        cat "${compareJsonPath}"
        exit 0
        ;;
    *)
        printf 'Unexpected gh args: %s\\n' "$*" >&2
        exit 1
        ;;
esac
`,
        );
        chmodSync(ghPath, 0o755);

        const stdout = execFileSync('bash', ['--norc', '--noprofile', '-euo', 'pipefail', '-c', script], {
            encoding: 'utf8',
            env: {
                ...process.env,
                PS1: '',
                PATH: `${tmpDir}:${process.env.PATH ?? ''}`,
                GH_TOKEN: 'test-token',
                EVENT_NAME: eventName,
                REPO: 'hammerjs/hammer.js',
                BRANCH: mock.branch ?? '2.1.0',
                HEAD_SHA: headSha,
                WORKFLOW_FILE: workflowFile,
                GITHUB_OUTPUT: outPath,
            },
        }).trim();

        const output = readFileSync(outPath, 'utf8').trim();
        const match = output.match(/^should_run=(true|false)$/m);
        if (!match) {
            throw new Error(`Missing should_run output in "${output}"`);
        }
        const ghCalls = readFileSync(ghLogPath, 'utf8').trim().split('\n').filter(Boolean);
        return { shouldRun: match[1], stdout, ghCalls };
    } finally {
        rmSync(tmpDir, { recursive: true, force: true });
    }
}

describe('Nightly workflow check-changes gate (ios.yml & fuzz.yml) & release dist parity', () => {
    for (const wf of ['ios.yml', 'fuzz.yml']) {
        const siblingWf = wf === 'ios.yml' ? 'fuzz.yml' : 'ios.yml';
        const script = extractChangeGateScript(wf);

        it(`${wf}: evaluates triggers, path filtering, renames, near-misses, branch encoding, and fallbacks accurately`, () => {
            expect(runGate(script, wf, 'workflow_dispatch', 'aaaa111').shouldRun).toBe('true');
            if (wf === 'ios.yml') {
                // Only ios.yml declares a pull_request trigger; fuzz.yml only runs on schedule/workflow_dispatch.
                expect(runGate(script, wf, 'pull_request', 'aaaa111').shouldRun).toBe('true');
            }

            const encodedRes = runGate(script, wf, 'schedule', 'aaaa111', {
                branch: 'release/2.1+rc',
                runsResponse: { workflow_runs: [] },
            });
            expect(encodedRes.shouldRun).toBe('true');
            expect(encodedRes.ghCalls[0]).toContain('branch=release%2F2.1%2Brc&event=schedule&status=success&per_page=1');

            expect(runGate(script, wf, 'schedule', 'aaaa111', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
            }).shouldRun).toBe('false');

            expect(runGate(script, wf, 'schedule', 'bbbb222', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: {
                    status: 'ahead',
                    files: [
                        { filename: 'README.md' },
                        { filename: 'CHANGELOG.md' },
                        { filename: 'eslint.config.js' },
                        { filename: 'docs/src/a.js' },
                        { filename: 'src2/a.js' },
                        { filename: 'package.json.bak' },
                        { filename: 'vitest/sub/foo.mjs' },
                        { filename: `.github/workflows/${siblingWf}` },
                        { filename: '.github/workflows/release.yml' },
                    ],
                },
            }).shouldRun).toBe('false');

            for (const changedFile of [
                'src/manager.js',
                'tests/fuzz/oracles.js',
                'scripts/build.mjs',
                'package.json',
                'package-lock.json',
                'vitest.ios.config.mjs',
                `.github/workflows/${wf}`,
            ]) {
                expect(runGate(script, wf, 'schedule', 'cccc333', {
                    runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                    compareResponse: { status: 'ahead', files: [{ filename: changedFile }] },
                }).shouldRun).toBe('true');
            }

            // Moving a testable file out of a watched path (only previous_filename matches) still triggers.
            expect(runGate(script, wf, 'schedule', 'cccc334', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: {
                    status: 'ahead',
                    files: [{ filename: 'docs/archived.md', previous_filename: 'src/moved.js' }],
                },
            }).shouldRun).toBe('true');

            for (const nonAheadStatus of ['diverged', 'behind', 'identical']) {
                expect(runGate(script, wf, 'schedule', 'dddd444', {
                    runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                    compareResponse: { status: nonAheadStatus, files: [{ filename: 'README.md' }] },
                }).shouldRun).toBe('true');
            }

            // 299 non-testable files stays skipped; 300 (GitHub compare truncation cap) falls back to true.
            expect(runGate(script, wf, 'schedule', 'eeee554', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: {
                    status: 'ahead',
                    files: Array.from({ length: 299 }, (_, i) => ({ filename: `docs/page-${i}.md` })),
                },
            }).shouldRun).toBe('false');

            expect(runGate(script, wf, 'schedule', 'eeee555', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: {
                    status: 'ahead',
                    files: Array.from({ length: 300 }, (_, i) => ({ filename: `docs/page-${i}.md` })),
                },
            }).shouldRun).toBe('true');

            expect(runGate(script, wf, 'schedule', 'ffff666', { runsExitCode: 1 }).shouldRun).toBe('true');
            expect(runGate(script, wf, 'schedule', 'ffff666', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareExitCode: 1,
            }).shouldRun).toBe('true');
        });
    }

    it('release.yml lists the exact same dist files as package.json across verify, upload, re-verify, and gh release upload', () => {
        const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
        const expectedDist = pkg.files.filter((f) => f.startsWith('hammer.')).sort();
        const releaseYml = readFileSync(path.join(rootDir, '.github', 'workflows', 'release.yml'), 'utf8');

        const extractHammerFiles = (pattern, label) => {
            const match = releaseYml.match(pattern);
            expect(match, `Missing ${label} block in release.yml`).toBeTruthy();
            return [...match[1].matchAll(/\bhammer(?:\.[a-z]+)+\b/g)].map((m) => m[0]).sort();
        };

        expect(extractHammerFiles(/DIST_FILES=\(([\s\S]+?)\)/, 'DIST_FILES')).toEqual(expectedDist);
        expect(extractHammerFiles(/name: release-dist\n\s+path: \|\n([\s\S]+?)\n\s+if-no-files-found:/, 'upload-artifact path')).toEqual(expectedDist);
        expect(extractHammerFiles(/\bFILES=\(([\s\S]+?)\)/, 'publish FILES')).toEqual(expectedDist);
        expect(extractHammerFiles(/gh release upload "\$\{RELEASE_TAG\}" \\\n([\s\S]+?)\n\s+--clobber/, 'gh release upload')).toEqual(expectedDist);
    });
});
