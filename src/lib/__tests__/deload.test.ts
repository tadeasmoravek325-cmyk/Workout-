import { describe, expect, it } from 'vitest';
import { exerciseHistory, lastSession, type Session } from '../../core/history';
import { analyzeTrend, trendPoints } from '../../core/progress/trend';
import { evaluateExercise } from '../../core/progress/engine';
import { detectPRs, suggestNext } from '../calc';
import { BUILTIN_EXERCISES } from '../../data/exercises';
import type { Workout, WorkoutSet } from '../../types';

const bench = BUILTIN_EXERCISES.find((e) => e.id === 'bench-press')!;
const DAY = 86_400_000;
const set = (weight: number, reps: number): WorkoutSet => ({ id: Math.random().toString(), type: 'normal', weight, reps, done: true }) as WorkoutSet;
const wo = (daysAgo: number, sets: WorkoutSet[], deload = false): Workout =>
  ({ id: 'w' + daysAgo, name: 'x', startedAt: Date.now() - daysAgo * DAY, finishedAt: Date.now() - daysAgo * DAY + 3.6e6, ...(deload ? { deload: true } : {}), exercises: [{ id: 'e' + daysAgo, exerciseId: 'bench-press', sets }] }) as unknown as Workout;
const target = { repMin: 8, repMax: 12, sets: 3, rir: 2 };

describe('deload workouts', () => {
  const hist: Session[] = exerciseHistory([wo(2, [set(60, 10), set(60, 10), set(60, 10)], true), wo(9, [set(70, 10), set(70, 9), set(70, 8)])], 'bench-press');

  it('flags the session and builds on the last normal one', () => {
    expect(hist[0].deload).toBe(true);
    expect(hist[1].deload).toBeUndefined();
    expect(lastSession(hist)?.sets[0].weight).toBe(70);
    expect(lastSession(hist.slice(0, 1))?.deload).toBe(true); // only deloads: use what there is
  });
  it('leaves deload sessions out of the trend', () => {
    expect(trendPoints(hist)).toHaveLength(1);
    // A drop to a light weight must not look like a decline.
    const sessions = exerciseHistory([wo(2, [set(60, 8)], true), wo(9, [set(70, 8)]), wo(16, [set(72.5, 8)]), wo(23, [set(75, 8)])], 'bench-press');
    expect(analyzeTrend(trendPoints(sessions)).state).toBe('decline'); // 70 < 72.5 < 75 only, the 60 is ignored
    expect(trendPoints(sessions).map((p) => p.best.weight)).toEqual([70, 72.5, 75]);
  });
  it('builds the advice for a normal workout on the sessions before the deload', () => {
    const a = evaluateExercise(bench, hist, target);
    expect(a.weight).toBe(70);
    expect(a.setReps).toEqual([11, 10, 9]);
  });
  it('suggests a lighter, easy workout for a deload and says what comes next', () => {
    const a = evaluateExercise(bench, hist, target, { deload: true });
    expect(a.state).toBe('deload');
    expect(a.weight).toBe(62.5); // 90 % of 70, rounded to 2.5
    expect(a.setReps).toEqual([10, 9, 8]);
    expect(a.reasons.join(' ')).toMatch(/next normal workout/);
    const s = suggestNext(bench, hist, { recent: 0, session: 0, deload: true }, Date.now(), target);
    expect(s?.kind).toBe('deload');
    expect(s?.weight).toBe(62.5);
  });
  it('does not change a normal workout when nothing is a deload', () => {
    const normal = exerciseHistory([wo(9, [set(70, 10), set(70, 9), set(70, 8)])], 'bench-press');
    expect(suggestNext(bench, normal, { recent: 0, session: 0 }, Date.now(), target)?.setReps).toEqual([11, 10, 9]);
  });

  it('counts a deload as a normal session when it matched or beat your last normal one', () => {
    const same = exerciseHistory([wo(2, [set(70, 10), set(70, 9), set(70, 8)], true), wo(9, [set(70, 10), set(70, 9), set(70, 8)])], 'bench-press');
    expect(same[0].deload).toBeUndefined();
    const better = exerciseHistory([wo(2, [set(72.5, 8)], true), wo(9, [set(70, 10), set(70, 9)])], 'bench-press');
    expect(better[0].deload).toBeUndefined();
    const worse = exerciseHistory([wo(2, [set(70, 8)], true), wo(9, [set(70, 10)])], 'bench-press');
    expect(worse[0].deload).toBe(true);
    // A matching deload is then what the next workout builds on, and it shows in the trend.
    expect(lastSession(same)?.workoutId).toBe(same[0].workoutId);
    expect(trendPoints(same)).toHaveLength(2);
  });
  it('counts a personal record made in a deload', () => {
    const earlier = [wo(9, [set(70, 8)])];
    const deload = wo(2, [set(72.5, 8)], true);
    const exMap = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));
    expect(detectPRs(deload, earlier, exMap).some((h) => h.kind === 'weight')).toBe(true);
  });
});
