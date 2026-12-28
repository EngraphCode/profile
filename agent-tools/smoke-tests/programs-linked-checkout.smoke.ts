import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { writeLine } from '../src/core/terminal-output.js';

/**
 * Smoke for command-line programs in a checkout reached through a link: a
 * TypeScript entry and the script that runs before an install each do their work
 * there. Each is given input that it refuses, so that its answer is seen. The script
 * is also imported by a program that Node reads from stdin, which must not run it.
 */

const checkout = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const linkHome = mkdtempSync(join(tmpdir(), 'programs-linked-checkout-smoke-'));
const link = join(linkHome, 'checkout');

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
} finally {
  rmSync(linkHome, { recursive: true });
}

writeLine('programs-linked-checkout smoke OK: both programs answer through a link');
