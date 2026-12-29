import { realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Whether Node was started with this module, and so whether it is to run as a
 * program or only to be imported. Real paths are compared, so the answer is the
 * same where the checkout is reached through a link.
 *
 * The answer is no where the script path names no file: Node then runs a program
 * from stdin (`node -`) or from its arguments (`node -e '…' word`), and this module
 * is imported by it.
 *
 * @param moduleUrl - the caller's `import.meta.url`.
 * @param entryPath - what Node was started with: `process.argv[1]`.
 * @param realpath - reads a path's real path; tests give a pure one.
 * @param exists - whether a path names something; tests give a pure one. The default
 *   throws where that cannot be read, which `existsSync` would report as absent.
 * @throws when the script is there and cannot be read, or the module's real path
 *   cannot be read, so that a program never ends in silence without having run.
 */
export function isEntryModule(
  moduleUrl: string,
  entryPath: string | undefined,
  realpath: (path: string) => string = (path) => realpathSync(path),
  exists: (path: string) => boolean = (path) =>
    statSync(path, { throwIfNoEntry: false }) !== undefined,
): boolean {
  return (
    entryPath !== undefined &&
    exists(entryPath) &&
    realpath(entryPath) === realpath(fileURLToPath(moduleUrl))
  );
}
