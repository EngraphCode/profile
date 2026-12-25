import { describe, expect, it } from 'vitest';

import { formatFitnessResponseDiscipline, getMode, runPracticeFitnessCheck } from './index.js';

describe('the Practice fitness index', () => {
  it('exports the reusable Practice fitness runner', () => {
    expect(runPracticeFitnessCheck).toBeTypeOf('function');
  });

  it('exports the reusable helpers', () => {
    expect(getMode(['--informational'])).toBe('informational');
    expect(formatFitnessResponseDiscipline()).toContain('Preserve substance first');
  });
});
