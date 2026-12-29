import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { writeLine } from '../src/core/terminal-output.js';

/**
 * Smoke for command-line programs in a checkout reached through a link: a
 * TypeScript entry and the script that runs before an install each do their work
 * there. Each is given input that it refuses, so that its answer is seen. The script
 * is also imported by a program that Node reads from stdin, which must not run it.
 *
 * The programs that are also imported, and so ask whether Node was started with
 * them, each give the same output and the same exit code by the plain path and
 * through the link. The arguments make each answer without changing anything:
 * its help, a refusal of its arguments, or a check that only reads. Each of these
 * runs in an empty folder. A program that Node reads from stdin also imports them all,
 * which must run none of them.
 */

const IMPORTED_PROGRAMS: readonly (readonly [program: string, ...args: string[]])[] = [
  ['agent-tools/src/bin/codex-reviewer-resolve.ts', '--help'],
  ['agent-tools/src/ci/ci-turbo-report.ts', 'no-such-summary.json'],
  ['agent-tools/src/commit-advisories/check-commit-skill-advisories.ts'],
  ['agent-tools/dist/src/encoding/check-encoding.js', '--help'],
  ['agent-tools/src/pr-throughput/cli.ts', '--help'],
  ['agent-tools/src/repo-check/repo-check.ts', '--help'],
  ['agent-tools/src/validators/fitness-vocabulary/validate-fitness-vocabulary.ts'],
  ['agent-tools/src/validators/operator-profile/operator-profile-sync.ts'],
];

const checkout = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const linkHome = mkdtempSync(join(tmpdir(), 'programs-linked-checkout-smoke-'));
const link = join(linkHome, 'checkout');
const emptyFolder = join(linkHome, 'empty');
const tsx = import.meta.resolve('tsx');

interface Answer {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Start one program by its path under `root`, and return what it wrote and its exit code. */
function answerFrom(root: string, program: string, args: readonly string[]): Answer {
  const run = spawnSync(process.execPath, ['--import', tsx, join(root, program), ...args], {
    cwd: emptyFolder,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: checkout, npm_config_user_agent: 'pnpm/0.0.0' },
    timeout: 60_000,
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

/** Start Node with these arguments, and assert the exit code and what stderr says. */
function assertRefusal(args: readonly string[], exitCode: number, says: RegExp): void {
  const run = spawnSync(process.execPath, args, {
    cwd: checkout,
    encoding: 'utf8',
    env: { ...process.env, npm_config_user_agent: 'pnpm/0.0.0' },
    timeout: 30_000,
  });
  if (run.error !== undefined) {
    throw run.error;
  }
  assert.equal(run.status, exitCode, `${args.join(' ')}: exit code; stderr:\n${run.stderr}`);
  assert.match(run.stderr, says, `${args.join(' ')}: what it says`);
}

try {
  // A junction needs no special right on Windows; other systems ignore the type.
  symlinkSync(checkout, link, 'junction');
  assertRefusal(
    [
      '--import',
      'tsx',
      join(link, 'agent-tools/src/version-guard/prevent-accidental-major-version.ts'),
    ],
    1,
    /No commit message file provided/u,
  );
  assertRefusal(
    [join(link, 'runtime-only-scripts/validate-package-manager-version.mjs')],
    1,
    /running pnpm 0\.0\.0 does not match the pinned pnpm/u,
  );
  const imported = spawnSync(process.execPath, ['--input-type=module', '-'], {
    cwd: checkout,
    encoding: 'utf8',
    env: { ...process.env, npm_config_user_agent: 'pnpm/0.0.0' },
    input: "await import('./runtime-only-scripts/validate-package-manager-version.mjs');",
    timeout: 30_000,
  });
  if (imported.error !== undefined) {
    throw imported.error;
  }
  assert.equal(imported.status, 0, `import from stdin: exit code; stderr:\n${imported.stderr}`);

  mkdirSync(emptyFolder);
  const allImported = spawnSync(process.execPath, ['--import', tsx, '--input-type=module', '-'], {
    cwd: emptyFolder,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: checkout, npm_config_user_agent: 'pnpm/0.0.0' },
    input: IMPORTED_PROGRAMS.map(
      ([program]) =>
        `await import(${JSON.stringify(pathToFileURL(join(checkout, program)).href)});`,
    ).join('\n'),
    timeout: 60_000,
  });
  if (allImported.error !== undefined) {
    throw allImported.error;
  }
  assert.deepEqual(
    { status: allImported.status, stdout: allImported.stdout, stderr: allImported.stderr },
    { status: 0, stdout: '', stderr: '' },
    `import of the programs from stdin: exit code and output; stderr:\n${allImported.stderr}`,
  );

  const failures: string[] = [];
  for (const [program, ...args] of IMPORTED_PROGRAMS) {
    const plain = answerFrom(checkout, program, args);
    assert.notEqual(plain.stdout + plain.stderr, '', `${program} must answer by the plain path`);
    try {
      assert.deepEqual(answerFrom(link, program, args), plain);
    } catch (error: unknown) {
      failures.push(`${program}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  assert.equal(
    failures.length,
    0,
    `${String(failures.length)} of ${String(IMPORTED_PROGRAMS.length)} programs answer otherwise through a link:\n${failures.join('\n')}`,
  );
} finally {
  rmSync(linkHome, { recursive: true });
}

writeLine(
  `programs-linked-checkout smoke OK: ${String(IMPORTED_PROGRAMS.length + 2)} programs answer through a link`,
);
