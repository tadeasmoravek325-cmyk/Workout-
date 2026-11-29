import { describe, expect, it } from 'vitest';
import { currentExerciseId } from '../../core/current';
import type { Workout, WorkoutSet } from '../../types';

const s = (done: boolean, at?: number): WorkoutSet => ({ id: Math.random().toString(), type: 'normal', weight: 60, reps: 8, done, completedAt: at }) as WorkoutSet;
const w = (exs: WorkoutSet[][]): Workout => ({ id: 'w', name: 'x', startedAt: 1, exercises: exs.map((sets, i) => ({ id: 'e' + i, exerciseId: 'bench-press', sets })) }) as unknown as Workout;

describe('currentExerciseId', () => {
  it('is null for an empty workout and the first exercise before anything is done', () => {
    expect(currentExerciseId(w([]))).toBeNull();
    expect(currentExerciseId(w([[s(false)], [s(false)]]))).toBe('e0');
  });
  it('stays on the exercise you are in the middle of', () => {
    expect(currentExerciseId(w([[s(true, 10), s(true, 11)], [s(true, 12), s(false)], [s(false)]]))).toBe('e1');
  });
  it('moves on when the last exercise is finished', () => {
    expect(currentExerciseId(w([[s(true, 10)], [s(true, 20), s(true, 21)], [s(false)]]))).toBe('e2');
  });
  it('follows the most recent tick, not the order in the workout', () => {
    // You went back to exercise 0 and ticked a set last; it still has one to do.
    expect(currentExerciseId(w([[s(true, 30), s(false)], [s(true, 20), s(true, 21)], [s(false)]]))).toBe('e0');
  });
  it('wraps to an earlier exercise with sets left, and ends on the last one when everything is done', () => {
    expect(currentExerciseId(w([[s(false)], [s(true, 5)]]))).toBe('e0');
    expect(currentExerciseId(w([[s(true, 1)], [s(true, 2)]]))).toBe('e1');
  });
  it('works for sets ticked before ticks were timestamped', () => {
    expect(currentExerciseId(w([[s(true)], [s(true), s(false)]]))).toBe('e1');
  });
});
