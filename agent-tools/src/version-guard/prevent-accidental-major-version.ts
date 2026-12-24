#!/usr/bin/env node

/**
 * `commit-msg` hook (wired in `.husky/commit-msg`) to prevent accidental major
 * version bumps. It runs whenever it is loaded, so nothing may import it; import
 * `major-version-check.ts` instead.
 */

import { argv, exit } from 'node:process';

import { runPreventAccidentalMajorVersion } from './major-version-check.js';

exit(runPreventAccidentalMajorVersion({ commitMsgFile: argv[2] }).exitCode);
