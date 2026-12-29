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
 * through the link. By the plain path each must end by itself with an exit code
 * and the words listed for it, so that two like crashes, or two launches that do
 * not end, never pass as the same answer. The arguments make each answer without
 * changing anything: its help, a refusal of its arguments, or a check that only
 * reads. Each of these runs in an empty folder. A program that Node reads from
 * stdin also imports them all, which must run none of them.
 */

interface ImportedProgram {
  readonly program: string;
  readonly args: readonly string[];
  /** More than one only where the program's verdict follows what the repository holds. */
  readonly exitCodes: readonly number[];
  /** Words that only the program's own work writes, whatever the repository holds. */
  readonly says: RegExp;
}

const IMPORTED_PROGRAMS: readonly ImportedProgram[] = [
  {
    program: 'agent-tools/src/bin/codex-reviewer-resolve.ts',
    args: ['--help'],
    exitCodes: [0],
    says: /^Usage: codex-reviewer-resolve /mu,
  },
  {
    program: 'agent-tools/src/ci/ci-turbo-report.ts',
    args: ['no-such-summary.json'],
    exitCodes: [0],
    says: /^::warning::Unable to generate Turbo summary: /mu,
  },
  {
    // The empty folder has no such script, so the first check that it starts fails.
    program: 'agent-tools/src/commit-advisories/check-commit-skill-advisories.ts',
    args: [],
    exitCodes: [1],
    says: /^commit-skill ADVISORY check "\w+" failed /mu,
  },
  {
    program: 'agent-tools/dist/src/encoding/check-encoding.js',
    args: ['--help'],
    exitCodes: [0],
    says: /^Usage: pnpm agent-tools:check-encoding /mu,
  },
  {
    program: 'agent-tools/src/pr-throughput/cli.ts',
    args: ['--help'],
    exitCodes: [0],
    says: /^Usage: pnpm agent-tools:pr-throughput /mu,
  },
  {
    program: 'agent-tools/src/repo-check/repo-check.ts',
    args: ['--help'],
    exitCodes: [0],
    says: /^Usage: pnpm agent-tools:repo-check /mu,
  },
  {
    // It exits 1 where the repository holds a retired word. Either verdict ends in these words.
    program: 'agent-tools/src/validators/fitness-vocabulary/validate-fitness-vocabulary.ts',
    args: [],
    exitCodes: [0, 1],
    says: /the three-zone vocabulary\./u,
  },
  {
    program: 'agent-tools/src/validators/operator-profile/operator-profile-sync.ts',
    args: [],
    exitCodes: [2],
    says: /usage: operator-profile-sync /u,
  },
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

/**
 * Start one program by its path under `root`, and return what it wrote and its exit code.
 * A launch that did not start, ran out of time or was ended by a signal is no answer: it throws.
 */
function answerFrom(root: string, program: string, args: readonly string[]): Answer {
  const run = spawnSync(process.execPath, ['--import', tsx, join(root, program), ...args], {
    cwd: emptyFolder,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: checkout, npm_config_user_agent: 'pnpm/0.0.0' },
    timeout: 60_000,
    killSignal: 'SIGKILL',
  });
  if (run.error !== undefined) {
    throw run.error;
  }
  assert.equal(run.signal, null, `${program} must end by itself; stderr:\n${run.stderr}`);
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
      ({ program }) =>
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
  for (const { program, args, exitCodes, says } of IMPORTED_PROGRAMS) {
    const plain = answerFrom(checkout, program, args);
    assert.ok(
      plain.status !== null && exitCodes.includes(plain.status),
      `${program}: exit code ${String(plain.status)} by the plain path, not ${exitCodes.join(' or ')}; stderr:\n${plain.stderr}`,
    );
    assert.match(plain.stdout + plain.stderr, says, `${program}: what it says by the plain path`);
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
