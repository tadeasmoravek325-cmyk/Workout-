import type { Exercise, WorkoutSet, Workout } from '../types';
import { priorTargetSets } from './muscles';
import { compareBest, type BestSet } from './progress/trend';
import { isLoggedWorkingSet } from './metrics';

export interface Session {
  workoutId: string;
  workoutName: string;
  date: number;
  sets: WorkoutSet[];
  /** Working sets done earlier in that workout on the same main muscles. Only known when the catalogue is passed. */
  priorSets?: number;
  /** The workout was marked as a deload and did not match your last normal session. A deload that did counts as a normal one. */
  deload?: boolean;
}

/** The session to build on: the latest one that was not a deload, or the latest of all when every session was. */
export function lastSession(sessions: Session[]): Session | undefined {
  return sessions.find((s) => !s.deload) ?? sessions[0];
}

/**
 * All finished sessions of an exercise, newest first. Only completed sets are included.
 * With the exercise catalogue each session also records how much work for the same muscle came before it
 * in that workout, so sessions done first and sessions done after the bench press can be told apart.
 */
export function exerciseHistory(workouts: Workout[], exerciseId: string, exMap?: Map<string, Exercise>): Session[] {
  const out: Session[] = [];
  const ex = exMap?.get(exerciseId);
  for (const w of workouts) {
    w.exercises.forEach((we, index) => {
      if (we.exerciseId !== exerciseId) return;
      const sets = we.sets.filter((s) => s.done);
      if (!sets.length) return;
      const session: Session = { workoutId: w.id, workoutName: w.name, date: w.startedAt, sets, ...(w.deload ? { deload: true } : {}) };
      if (ex && exMap) session.priorSets = priorTargetSets(ex, w, index, exMap);
      out.push(session);
    });
  }
  out.sort((a, b) => b.date - a.date);
  // A deload that was at least as good as your last normal session proves what you can do, so it counts as a normal session.
  out.forEach((s, i) => {
    if (!s.deload) return;
    const older = out.slice(i + 1).find((x) => !x.deload);
    const mine = bestSet(s);
    const theirs = older && bestSet(older);
    if (mine && theirs && compareBest(mine, theirs) >= 0) delete s.deload;
  });
  return out;
}

/** The heaviest working set of a session, at the same weight the one with most reps. */
function bestSet(s: Session): BestSet | null {
  let best: BestSet | null = null;
  for (const x of s.sets) {
    if (!isLoggedWorkingSet(x) || (x.reps ?? 0) <= 0) continue;
    const c = { weight: x.weight ?? 0, reps: x.reps ?? 0 };
    if (!best || compareBest(c, best) > 0) best = c;
  }
  return best;
}
