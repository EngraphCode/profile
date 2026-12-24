import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { claudePolicyRoutes } from './claude-adapter.js';
import { renderClaudeDecision } from './claude-renderer.js';
import { dispatchPreToolUse, type RunPreToolUseDispatchOptions } from './dispatcher.js';

/**
 * Composition root for the unified PreToolUse hook: one artefact serves the
 * Bash, Edit, and Write matchers by wiring the three production routes and
 * the Claude-contract renderer into the bounded dispatcher.
 *
 * @packageDocumentation
 */

/**
 * Run the unified PreToolUse dispatch with the production routes (bash,
 * claude-content, copilot-compat-string) and the Claude renderer. Seams in
 * {@link RunPreToolUseDispatchOptions} exist for tests and composition;
 * production invocation passes none.
 */
export async function runPreToolUseDispatch(
  options: RunPreToolUseDispatchOptions = {},
): Promise<{ exitCode: number }> {
  return dispatchPreToolUse(claudePolicyRoutes, renderClaudeDecision, options);
}

// Real paths, because a checkout reached through a symbolic link starts this file by another name.
const startedPath = process.argv[1];
const ownPath = fileURLToPath(import.meta.url);

if (startedPath !== undefined && realpathSync(startedPath) === realpathSync(ownPath)) {
  const { exitCode } = await runPreToolUseDispatch();
  process.exit(exitCode);
}
