import type { CalorieSettings, Workout } from '../types';

/**
 * Weekly calorie tracking against a goal that moves with activity. The goal of a day is the rest-day goal plus a bonus on
 * days with a finished workout plus any extra you add for other activity. The week's goal is the sum of its seven
 * day goals, so a heavy training week has a higher target than a rest week. Pure functions.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Local date key, YYYY-MM-DD. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a date key. */
export function dayStart(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export interface CalorieDay {
  key: string;
  /** Local midnight. */
  ts: number;
  /** Goal for this day, kcal: rest-day goal + workout bonus + extra. */
  goal: number;
  bonus: number;
  extra: number;
  hasWorkout: boolean;
  eaten?: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface CalorieWeek {
  days: CalorieDay[];
  /** Goal for the whole week, kcal. */
  weekGoal: number;
  /** Eaten on the days that were logged. */
  eaten: number;
  /** Goal of only the logged days, to compare like with like. */
  goalOfLogged: number;
  /** Logged days: positive is over the goal. */
  difference: number;
  loggedDays: number;
  /** Past days with nothing logged. */
  missingDays: number;
  /** Goal of the days that count: the logged days and the days still to come. Past days with nothing logged are left out. */
  trackedGoal: number;
  /** What is left of that goal. Negative when over. */
  remaining: number;
  /** Days that can still be logged: today (if empty) and the days after it. */
  daysLeft: number;
  /** Remaining goal spread over those days, or null when there is no goal or no day left. */
  perDayLeft: number | null;
  hasGoal: boolean;
}

/**
 * The week starting at `weekStart` (a Monday, local midnight). A day counts as a workout day when it has a workout with
 * at least one finished set, including the one in progress.
 */
export function calorieWeek(settings: CalorieSettings | undefined, workouts: Workout[], weekStart: number, now: number, active?: Workout | null): CalorieWeek {
  const goal = settings?.goal ?? 0;
  const bonus = settings?.workoutBonus ?? 0;
  const log = settings?.log ?? {};
  const todayKey = dayKey(now);
  const trained = new Set<string>();
  for (const w of [...workouts, ...(active ? [active] : [])]) {
    if (w.exercises.some((e) => e.sets.some((s) => s.done))) trained.add(dayKey(w.startedAt));
  }

  const days: CalorieDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    const ts = d.getTime();
    const key = dayKey(ts);
    const hasWorkout = trained.has(key);
    const extra = log[key]?.extra ?? 0;
    const dayBonus = hasWorkout ? bonus : 0;
    days.push({ key, ts, goal: goal + dayBonus + extra, bonus: dayBonus, extra, hasWorkout, eaten: log[key]?.eaten, isToday: key === todayKey, isFuture: key > todayKey });
  }

  const logged = days.filter((d) => d.eaten !== undefined);
  const eaten = logged.reduce((a, d) => a + (d.eaten ?? 0), 0);
  const goalOfLogged = logged.reduce((a, d) => a + d.goal, 0);
  const weekGoal = days.reduce((a, d) => a + d.goal, 0);
  const daysLeft = days.filter((d) => d.eaten === undefined && (d.isToday || d.isFuture)).length;
  const goalOfDaysLeft = days.filter((d) => d.eaten === undefined && (d.isToday || d.isFuture)).reduce((a, d) => a + d.goal, 0);
  const trackedGoal = goalOfLogged + goalOfDaysLeft;
  const remaining = trackedGoal - eaten;
  return {
    days,
    weekGoal,
    eaten,
    goalOfLogged,
    difference: eaten - goalOfLogged,
    loggedDays: logged.length,
    missingDays: days.filter((d) => d.eaten === undefined && !d.isToday && !d.isFuture).length,
    trackedGoal,
    remaining,
    daysLeft,
    perDayLeft: goal > 0 && daysLeft > 0 ? Math.round(remaining / daysLeft) : null,
    hasGoal: goal > 0,
  };
}
