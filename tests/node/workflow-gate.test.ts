import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

function extractChangeGateScript(workflowFile: string): string {
    const fullPath = path.join(rootDir, '.github', 'workflows', workflowFile);
    const content = readFileSync(fullPath, 'utf8');
    const match = content.match(/run: \|\n([\s\S]+?)\n\n  (?:ios-safari|deep-fuzz):/);
    if (!match) {
        throw new Error(`Could not locate check-changes run script in ${workflowFile}`);
    }
    return match[1].replace(/^          /gm, '');
}

interface MockGhSpec {
    runsResponse?: unknown;
    runsExitCode?: number;
    compareResponse?: unknown;
    compareExitCode?: number;
}

function runGate(
    script: string,
    workflowFile: string,
    eventName: string,
    headSha: string,
    mock: MockGhSpec = {},
): { shouldRun: string; stdout: string } {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'hammer-wf-gate-'));
    try {
        const ghPath = path.join(tmpDir, 'gh');
        const outPath = path.join(tmpDir, 'github_output');
        const runsJsonPath = path.join(tmpDir, 'runs.json');
        const compareJsonPath = path.join(tmpDir, 'compare.json');
        writeFileSync(outPath, '');
        writeFileSync(runsJsonPath, JSON.stringify(mock.runsResponse ?? { workflow_runs: [] }));
        writeFileSync(compareJsonPath, JSON.stringify(mock.compareResponse ?? { status: 'ahead', files: [] }));
        const runsExit = mock.runsExitCode ?? 0;
        const compareExit = mock.compareExitCode ?? 0;
        writeFileSync(
            ghPath,
            `#!/bin/sh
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
        printf 'Unexpected gh args: %s\n' "$*" >&2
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
                BRANCH: 'master',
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
        return { shouldRun: match[1], stdout };
    } finally {
        rmSync(tmpDir, { recursive: true, force: true });
    }
}

describe('Nightly workflow check-changes gate (ios.yml & fuzz.yml)', () => {
    for (const wf of ['ios.yml', 'fuzz.yml'] as const) {
        const siblingWf = wf === 'ios.yml' ? 'fuzz.yml' : 'ios.yml';
        const script = extractChangeGateScript(wf);

        it(`${wf}: evaluates schedule, PR, manual dispatch, path filtering, and fallbacks accurately`, () => {
            // Non-schedule events always run without querying the API
            expect(runGate(script, wf, 'workflow_dispatch', 'aaaa111').shouldRun).toBe('true');
            expect(runGate(script, wf, 'pull_request', 'aaaa111').shouldRun).toBe('true');

            // First run on branch (no prior green run) runs
            expect(runGate(script, wf, 'schedule', 'aaaa111', { runsResponse: { workflow_runs: [] } }).shouldRun).toBe('true');

            // Same HEAD SHA as last successful run skips
            expect(runGate(script, wf, 'schedule', 'aaaa111', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
            }).shouldRun).toBe('false');

            // Docs-only & sibling-workflow-only diffs skip
            expect(runGate(script, wf, 'schedule', 'bbbb222', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: {
                    status: 'ahead',
                    files: [
                        { filename: 'README.md' },
                        { filename: 'CHANGELOG.md' },
                        { filename: `.github/workflows/${siblingWf}` },
                        { filename: '.github/workflows/release.yml' },
                    ],
                },
            }).shouldRun).toBe('false');

            // Source, test, build config, and own workflow edits trigger a run
            for (const changedFile of [
                'src/manager.ts',
                'tests/fuzz/oracles.ts',
                'package.json',
                'package-lock.json',
                'vitest.ios.config.ts',
                'tsconfig.test.json',
                'tsdown.config.ts',
                `.github/workflows/${wf}`,
            ]) {
                expect(runGate(script, wf, 'schedule', 'cccc333', {
                    runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                    compareResponse: { status: 'ahead', files: [{ filename: changedFile }] },
                }).shouldRun).toBe('true');
            }

            // Diverged history (force-push/rebase) fails open -> true
            expect(runGate(script, wf, 'schedule', 'dddd444', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: { status: 'diverged', files: [{ filename: 'README.md' }] },
            }).shouldRun).toBe('true');

            // Truncated compare list (>= 300 files) fails open -> true
            expect(runGate(script, wf, 'schedule', 'eeee555', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareResponse: {
                    status: 'ahead',
                    files: Array.from({ length: 300 }, (_, i) => ({ filename: `docs/page-${i}.md` })),
                },
            }).shouldRun).toBe('true');

            // GitHub API failures fail open -> true
            expect(runGate(script, wf, 'schedule', 'ffff666', { runsExitCode: 1 }).shouldRun).toBe('true');
            expect(runGate(script, wf, 'schedule', 'ffff666', {
                runsResponse: { workflow_runs: [{ head_sha: 'aaaa111' }] },
                compareExitCode: 1,
            }).shouldRun).toBe('true');
        });
    }
});
