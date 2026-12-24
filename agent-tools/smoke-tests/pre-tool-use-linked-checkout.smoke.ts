import assert from 'node:assert/strict';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { writeLine } from '../src/core/terminal-output.js';

/**
 * Smoke for the built PreToolUse guard in a checkout reached through a symbolic
 * link: `CLAUDE_PROJECT_DIR` names the link, as it does when a session is
 * started there. The guard must answer as it does by the plain path, a refusal
 * for a barred command and its pass sign for an ordinary one. The commands are
 * text in a payload; nothing runs them.
 */

const GUARD = 'agent-tools/dist/src/hook-policy/pre-tool-use-dispatch.js';
const checkout = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const linkHome = mkdtempSync(join(tmpdir(), 'guard-linked-checkout-smoke-'));
const link = join(linkHome, 'checkout');

/** Give the guard one Bash payload, with the checkout named by `root`. */
function runGuard(root: string, nodeOptions: string, command: string): SpawnSyncReturns<string> {
  return spawnSync(
    process.execPath,
    [join(root, '.claude/hooks/run-pretooluse-guard.mjs'), GUARD],
    {
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: root, NODE_OPTIONS: nodeOptions },
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
      timeout: 10_000,
    },
  );
}

/** Assert that the guard, reached by this root, refuses a barred command and passes an ordinary one. */
function assertAnswers(root: string, nodeOptions = ''): void {
  const how = `root ${root}, NODE_OPTIONS "${nodeOptions}"`;

  const refused = runGuard(root, nodeOptions, 'git add -A');
  assert.equal(refused.status, 0, `${how}: a refusal exits 0; stderr:\n${refused.stderr}`);
  assert.match(
    refused.stdout,
    /"permissionDecision":"deny"/,
    `${how}: a barred command is refused`,
  );

  const passed = runGuard(root, nodeOptions, 'echo smoke');
  assert.equal(passed.status, 0, `${how}: a pass exits 0; stderr:\n${passed.stderr}`);
  assert.equal(passed.stdout, '', `${how}: a pass leaves stdout empty`);
  assert.match(passed.stderr, /no policy match/, `${how}: a pass writes its sign`);
}

try {
  symlinkSync(checkout, link, 'dir');
  assertAnswers(checkout);
  assertAnswers(link);
  assertAnswers(link, '--preserve-symlinks-main');
} finally {
  rmSync(linkHome, { recursive: true });
}

writeLine(
  'pre-tool-use-linked-checkout smoke OK: the guard answers through a link as by the plain path',
);
