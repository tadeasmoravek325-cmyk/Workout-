import type { Exercise, Workout } from '../../types';

/**
 * A deload lowers the load by about 10 % and keeps the reps. This is the practical recommendation for strength and
 * physique training (Bell et al. 2023/2024, "A Practical Approach to Deloading": decrease %RM by ~10 % while keeping the
 * repetitions, and keep every set easy with 1–3 reps in reserve). It is expert consensus, not a trial result.
 */
export const DELOAD_FACTOR = 0.9;

/** Loads are rounded to what the bar or dumbbell rack allows: 1 kg steps below 20 kg, 2.5 kg above. */
export function deloadWeight(kg: number): number {
  const step = kg < 20 ? 1 : 2.5;
  const lighter = Math.round((kg * DELOAD_FACTOR) / step) * step;
  return lighter < kg ? lighter : Math.max(0, kg - step);
}

const adjustable = (ex: Exercise | undefined) => ex?.type === 'weight_reps' || ex?.type === 'weighted_bodyweight';

/**
 * Switching Deload on: the loads of sets that are not done yet go down by about 10 %. The original weight is kept on the
 * set so that switching Deload off puts it back. Done sets and exercises without a load are left alone.
 */
export function applyDeload(w: Workout, exMap: Map<string, Exercise>): void {
  for (const we of w.exercises) {
    if (!adjustable(exMap.get(we.exerciseId))) continue;
    for (const s of we.sets) {
      if (s.done || !s.weight || s.weight <= 0 || s.normalWeight !== undefined) continue;
      s.normalWeight = s.weight;
      s.weight = deloadWeight(s.weight);
    }
  }
}

/** Switching Deload off: sets whose weight was lowered by Deload and not changed since go back to their normal weight. */
export function undoDeload(w: Workout): void {
  for (const we of w.exercises) {
    for (const s of we.sets) {
      if (s.normalWeight === undefined) continue;
      if (!s.done && s.weight === deloadWeight(s.normalWeight)) s.weight = s.normalWeight;
      delete s.normalWeight;
    }
  }
}
