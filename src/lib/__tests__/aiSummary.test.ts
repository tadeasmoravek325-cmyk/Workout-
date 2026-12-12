import { describe, expect, it } from 'vitest';
import { aiSummary } from '../aiSummary';
import { BUILTIN_EXERCISES } from '../../data/exercises';
import { defaultSettings } from '../calc';
import type { Workout, WorkoutSet } from '../../types';

const exMap = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));
const set = (id: string, weight: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ id, type: 'normal', weight, reps, done: true, ...extra });
const wk = (id: string, startedAt: number, sets: WorkoutSet[], extra: Partial<Workout> = {}): Workout =>
  ({ id, name: 'Push', startedAt, finishedAt: startedAt + 3600_000, exercises: [{ id: 'x' + id, exerciseId: 'bench-press', sets }], ...extra }) as Workout;

describe('aiSummary', () => {
  const settings = { ...defaultSettings(), phase: 'cut' as const };
  const old = wk('a', Date.UTC(2026, 0, 1), [set('1', 90, 5), set('2', 90, 5)]);
  const now = wk('b', Date.UTC(2026, 0, 8), [set('1', 60, 10, { type: 'warmup' }), set('2', 92.5, 5, { rpe: 8 }), set('3', 80, 8, { type: 'drop' }), set('4', 90, 5, { done: false })], { notes: 'Felt strong' });
  const text = aiSummary(now, [old], exMap, settings);

  it('states the context and the numbers', () => {
    expect(text).toContain('Push, 2026-01-08');
    expect(text).toContain('body goal: cutting');
    expect(text).toContain('2 working sets');
  });
  it('lists sets with type and RIR, and skips sets that were not done', () => {
    expect(text).toContain('60 kg x 10 (warm-up)');
    expect(text).toContain('92.5 kg x 5 (RIR 2)');
    expect(text).toContain('80 kg x 8 (drop set)');
    expect(text).not.toContain('90 kg x 5 \n');
    expect(text.match(/\n {2}\d\. /g)).toHaveLength(3);
  });
  it('compares with last time and includes the target and notes', () => {
    expect(text).toContain('Last time (2026-01-01): 90 kg x 5; 90 kg x 5');
    expect(text).toMatch(/Target: \d+ sets of \d+-\d+ reps/);
    expect(text).toContain('Workout note: Felt strong');
  });
});
