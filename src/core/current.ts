import type { Workout } from '../types';

/**
 * The exercise you are on in a running workout, so the screen can open there.
 * It is the one with the most recently ticked set if that still has sets to do, otherwise the next exercise that has
 * sets to do, otherwise the first one with sets to do, otherwise the last exercise. Returns the workout exercise id.
 */
export function currentExerciseId(w: Workout): string | null {
  const exs = w.exercises;
  if (!exs.length) return null;
  const open = (i: number) => exs[i].sets.some((s) => !s.done);
  let lastIdx = -1;
  let lastAt = -1;
  exs.forEach((e, i) => {
    e.sets.forEach((s) => {
      if (!s.done) return;
      // Sets ticked before ticks were timestamped fall back to their position in the workout.
      const at = s.completedAt ?? i;
      if (at >= lastAt) {
        lastAt = at;
        lastIdx = i;
      }
    });
  });
  if (lastIdx >= 0 && open(lastIdx)) return exs[lastIdx].id;
  const start = lastIdx >= 0 ? lastIdx + 1 : 0;
  for (let i = start; i < exs.length; i++) if (open(i)) return exs[i].id;
  for (let i = 0; i < exs.length; i++) if (open(i)) return exs[i].id;
  return exs[exs.length - 1].id;
}
