import { describe, expect, it } from 'vitest';
import { effortOptions, effortValue, rirToRpe, storedRpe } from '../../core/effort';
import { rirOf } from '../../core/progress/engine';

describe('effort scale', () => {
  it('stores RIR as RPE and reads it back', () => {
    expect(rirToRpe(2)).toBe(8);
    expect(storedRpe('rir', 0)).toBe(10);
    expect(storedRpe('rpe', 8)).toBe(8);
    expect(effortValue('rir', 8)).toBe(2);
    expect(effortValue('rpe', 8)).toBe(8);
    expect(effortValue('rir', undefined)).toBeUndefined();
  });
  it('gives the engine the same RIR whichever scale you log in', () => {
    expect(rirOf(storedRpe('rir', 2))).toBe(2);
    expect(rirOf(storedRpe('rpe', 8))).toBe(2);
    expect(rirOf(storedRpe('rir', 0))).toBe(0);
  });
  it('offers whole RIR values and keeps one that is already set', () => {
    expect(effortOptions('rir')).toEqual([0, 1, 2, 3, 4, 5]);
    expect(effortOptions('rir', 9.5)).toEqual([0, 0.5, 1, 2, 3, 4, 5]); // an old half-step RPE 9.5 is RIR 0.5
    expect(effortOptions('rpe', 8)).toContain(8);
  });
});
