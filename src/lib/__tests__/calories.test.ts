import { describe, expect, it } from 'vitest';
import { calorieWeek, dayKey } from '../../core/calories';
import type { Workout } from '../../types';

// Week of Monday 2026-06-01. "now" is Thursday 4 June at noon.
const MON = new Date(2026, 5, 1).getTime();
const at = (day: number, h = 12) => new Date(2026, 5, day, h).getTime();
const NOW = at(4);
const trained = (day: number): Workout => ({ id: 'w' + day, name: 'x', startedAt: at(day, 10), exercises: [{ id: 'e', exerciseId: 'bench-press', sets: [{ id: 's', type: 'normal', done: true }] }] }) as unknown as Workout;

describe('calorieWeek', () => {
  const settings = { goal: 2000, workoutBonus: 300, log: { '2026-06-01': { eaten: 2400 }, '2026-06-02': { eaten: 1900 }, '2026-06-03': { eaten: 2100 } } };

  it('uses local date keys', () => {
    expect(dayKey(at(4, 23))).toBe('2026-06-04');
    expect(dayKey(at(4, 0))).toBe('2026-06-04');
  });
  it('raises the goal on workout days only', () => {
    const w = calorieWeek(settings, [trained(1), trained(3)], MON, NOW);
    expect(w.days.map((d) => d.goal)).toEqual([2300, 2000, 2300, 2000, 2000, 2000, 2000]);
    expect(w.weekGoal).toBe(14600);
  });
  it('adds extra activity to that day only', () => {
    const w = calorieWeek({ ...settings, log: { ...settings.log, '2026-06-02': { eaten: 1900, extra: 500 } } }, [], MON, NOW);
    expect(w.days[1].goal).toBe(2500);
    expect(w.days[0].goal).toBe(2000);
  });
  it('compares logged days with the goal of those same days', () => {
    const w = calorieWeek(settings, [trained(1)], MON, NOW);
    expect(w.eaten).toBe(6400);
    expect(w.goalOfLogged).toBe(2300 + 2000 + 2000);
    expect(w.difference).toBe(6400 - 6300);
    expect(w.loggedDays).toBe(3);
  });
  it('spreads what is left over today and the days after it', () => {
    const w = calorieWeek(settings, [trained(1)], MON, NOW);
    // Thu to Sun: 4 days with no workout, 2000 each. Tracked goal: 6300 logged + 8000 to come.
    expect(w.daysLeft).toBe(4);
    expect(w.trackedGoal).toBe(14300);
    expect(w.remaining).toBe(14300 - 6400);
    expect(w.perDayLeft).toBe(Math.round((14300 - 6400) / 4));
  });
  it('leaves past days with nothing logged out of the comparison and says how many', () => {
    const w = calorieWeek({ goal: 2000, log: { '2026-06-01': { eaten: 2000 } } }, [], MON, NOW);
    expect(w.missingDays).toBe(2); // Tuesday and Wednesday
    expect(w.trackedGoal).toBe(2000 + 4 * 2000);
  });
  it('counts today as a workout day while the workout is in progress', () => {
    const w = calorieWeek(settings, [], MON, NOW, trained(4));
    expect(w.days[3].hasWorkout).toBe(true);
    expect(w.days[3].goal).toBe(2300);
  });
  it('ignores a workout with nothing finished', () => {
    const empty = { ...trained(2), exercises: [{ id: 'e', exerciseId: 'bench-press', sets: [{ id: 's', type: 'normal', done: false }] }] } as unknown as Workout;
    expect(calorieWeek(settings, [empty], MON, NOW).days[1].hasWorkout).toBe(false);
  });
  it('has no per-day figure without a goal', () => {
    const w = calorieWeek(undefined, [], MON, NOW);
    expect(w.hasGoal).toBe(false);
    expect(w.perDayLeft).toBeNull();
  });
});
