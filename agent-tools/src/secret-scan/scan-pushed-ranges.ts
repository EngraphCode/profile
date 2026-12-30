import {
  computePushScanRanges,
  degradedScanWarning,
  type ComputePushScanRangesInput,
} from './compute-push-scan-ranges.js';

/**
 * The arguments gitleaks is given for one range of pushed commits. An allowance
 * is written in `.gitleaks.toml`, with its reason.
 */
export function pushedRangeArgs(range: string): string[] {
  return [
    'detect',
    '--redact=100',
    '--ignore-gitleaks-allow',
    '--source',
    '.',
    `--log-opts=${range}`,
  ];
}

/**
 * Run `scanRange` over each computed range. `scanRange` returns true when a
 * range is clean, false when gitleaks reports a leak or fails to run. Pure
 * orchestration over an injected scanner and an injected warning sink.
 *
 * A scan that has lost its incremental range is announced through `warn`
 * BEFORE the first range runs (R6) — after the walk, an operator has already
 * spent the minutes the warning exists to explain.
 *
 * gitleaks always honours a `.gitleaksignore` in the folder it scans, and has no
 * option against it, so nothing is scanned while there is one.
 *
 * @returns the process exit code: 0 when every range is clean, 1 otherwise.
 */
export function runPushSecretScan(
  args: ComputePushScanRangesInput,
  scanRange: (range: string) => boolean,
  warn: (message: string) => void,
  ignoreFileExists: boolean,
): number {
  if (ignoreFileExists) {
    warn(
      'secret scan: write an allowance in .gitleaks.toml, with its reason, and remove .gitleaksignore.\n',
    );
    return 1;
  }
  const ranges = computePushScanRanges(args);
  const degraded = degradedScanWarning(ranges, args);
  if (degraded !== undefined) {
    warn(degraded);
  }
  let allClean = true;
  for (const range of ranges) {
    if (!scanRange(range)) {
      allClean = false;
    }
  }
  return allClean ? 0 : 1;
}
