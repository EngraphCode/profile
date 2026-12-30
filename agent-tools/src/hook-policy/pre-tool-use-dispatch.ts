import { runPreToolUseDispatch } from './pre-tool-use-runner.js';

/**
 * Executable for the unified PreToolUse hook: it runs the guard and exits with
 * its code. It runs whenever it is loaded, so nothing may import it; import
 * `pre-tool-use-runner.ts` instead.
 *
 * @packageDocumentation
 */

const { exitCode } = await runPreToolUseDispatch();
process.exit(exitCode);
