#!/usr/bin/env node

import { runPracticeFitnessCheck } from './index.js';

const exitCode = await runPracticeFitnessCheck();
process.exit(exitCode);
