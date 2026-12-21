import { describe, expect, it } from 'vitest';
import { applyDeload, deloadWeight, undoDeload } from '../../core/progress/deload';
import { BUILTIN_EXERCISES } from '../../data/exercises';
import type { Workout, WorkoutSet } from '../../types';

const exMap = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));
const set = (id: string, weight: number | undefined, done = false): WorkoutSet => ({ id, type: 'normal', weight, reps: 8, done });
const wk = (): Workout =>
  ({
    id: 'w',
    name: 'Push',
    startedAt: 0,
    exercises: [
      { id: 'a', exerciseId: 'bench-press', sets: [set('1', 100, true), set('2', 100), set('3', 62.5)] },
      { id: 'b', exerciseId: 'pull-up', sets: [set('4', undefined)] },
    ],
  }) as Workout;

describe('deload', () => {
  it('lowers a load by about 10 %, on weights the bar can make', () => {
    expect(deloadWeight(100)).toBe(90);
    expect(deloadWeight(62.5)).toBe(57.5);
    expect(deloadWeight(12)).toBe(11);
    expect(deloadWeight(2)).toBeLessThan(2);
  });
  it('lowers only sets that are not done and leaves exercises without a load alone', () => {
    const w = wk();
    applyDeload(w, exMap);
    expect(w.exercises[0].sets.map((s) => s.weight)).toEqual([100, 90, 57.5]);
    expect(w.exercises[1].sets[0].weight).toBeUndefined();
  });
  it('switching it off puts the weights back, except those you changed yourself', () => {
    const w = wk();
    applyDeload(w, exMap);
    w.exercises[0].sets[2].weight = 70;
    undoDeload(w);
    expect(w.exercises[0].sets.map((s) => s.weight)).toEqual([100, 100, 70]);
    expect(w.exercises[0].sets.every((s) => s.normalWeight === undefined)).toBe(true);
  });
  it('does not lower twice', () => {
    const w = wk();
    applyDeload(w, exMap);
    applyDeload(w, exMap);
    expect(w.exercises[0].sets[1].weight).toBe(90);
  });
});
