#!/usr/bin/env node
/**
 * `pnpm agent-tools:check-commit-message`
 *
 * Test a commit message against this repo's commitlint configuration in
 * isolation from the rest of the pre-commit / commit-msg hook chain.
 *
 * Mirrors `git commit`'s message intake:
 *   -m <msg>     One paragraph (subject, or a body paragraph). Repeat to add
 *                more paragraphs (joined by blank lines, identical to
 *                `git commit -m … -m …`).
 *   -F <file>    Read the message from <file>. Use `-F -` to read from stdin
 *                (matches `git commit -F -`).
 *   (no flags)   Read the message from stdin.
 *
 * `-m` and `-F` are mutually exclusive (matches `git commit`).
 *
 * Exit codes:
 *   0  message conforms to the active commitlint config
 *   1  message violates the active commitlint config
 *   2  invalid usage / unreadable input
 *
 * The TypeScript port of the former `scripts/check-commit-message.sh`,
 * promoted to `src/` under the TypeScript-only workspace-script rule (workspace scripts are TypeScript) and
 * §5 (logic warranting tests belongs in `src/`); the pure argument-parsing and
 * message-assembly helpers are in `commit-message-intake.ts`, with their unit tests.
 *
 * It runs whenever it is loaded, so nothing may import it.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { resolvePnpm } from '../spawn/pnpm-path.js';

import { assembleMessage, parseArgs, USAGE, type ParsedArgs } from './commit-message-intake.js';

/** Read all of stdin synchronously (the file descriptor `0`). */
function readStdin(): string {
  return readFileSync(0, 'utf8');
}

/** Resolve the commit-message text for a non-error parsed intent. */
function resolveMessage(parsed: Exclude<ParsedArgs, { kind: 'error' }>): string {
  if (parsed.kind === 'messages') {
    return assembleMessage(parsed.msgs);
  }
  if (parsed.kind === 'file') {
    if (parsed.file === '-') {
      return readStdin();
    }
    try {
      return readFileSync(parsed.file, 'utf8');
    } catch {
      process.stderr.write(`check-commit-message: cannot read file: ${parsed.file}\n`);
      process.exit(2);
    }
  }
  if (process.stdin.isTTY === true) {
    process.stderr.write(
      `check-commit-message: no message provided (no -m, no -F, stdin is a TTY).\n${USAGE}\n`,
    );
    process.exit(2);
  }
  return readStdin();
}

/**
 * Run commitlint from the repo root against the message in a temp file, so it
 * picks up the canonical `commitlint.config.mjs` and mirrors `.husky/commit-msg`
 * using the repo-pinned dependency graph. The temp file is always cleaned up.
 */
function runCommitlint(message: string): number {
  const repoRoot = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).stdout.trim();
  const dir = mkdtempSync(join(tmpdir(), 'commitlint-check-'));
  const messageFile = join(dir, 'COMMIT_EDITMSG');
  try {
    writeFileSync(messageFile, message);
    // Bare 'pnpm' never reaches spawn (the agent-tools invariant, and on
    // Windows a shell-less by-name spawn cannot resolve the .cmd shim).
    const pnpm = resolvePnpm(process.env);
    if (!pnpm.ok) {
      process.stderr.write(`${pnpm.error.message}\n`);
      return 2;
    }
    const result = spawnSync(
      pnpm.value.file,
      [...pnpm.value.leadingArgs, 'exec', 'commitlint', '--edit', messageFile],
      {
        cwd: repoRoot,
        stdio: 'inherit',
        env: pnpm.value.env,
      },
    );
    return result.status ?? 2;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(): never {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.kind === 'error') {
    process.stderr.write(`${parsed.message}\n`);
    process.exit(2);
  }
  process.exit(runCommitlint(resolveMessage(parsed)));
}

main();
