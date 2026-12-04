/** Effort is stored as RPE. Reps in reserve are RPE counted from the other end: RIR = 10 − RPE. */
export type EffortScale = 'rir' | 'rpe';

export const RIR_OPTIONS = [0, 1, 2, 3, 4, 5];
export const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

export const rirToRpe = (rir: number) => 10 - rir;
export const rpeToRir = (rpe: number) => 10 - rpe;

/** The options a picker offers for a scale, always including the value already set. */
export function effortOptions(scale: EffortScale, currentRpe?: number): number[] {
  const base = scale === 'rir' ? RIR_OPTIONS : RPE_OPTIONS;
  if (currentRpe === undefined) return base;
  const cur = scale === 'rir' ? rpeToRir(currentRpe) : currentRpe;
  return base.includes(cur) ? base : [...base, cur].sort((a, b) => a - b);
}

/** The value shown for a stored RPE on the chosen scale. */
export const effortValue = (scale: EffortScale, rpe: number | undefined) => (rpe === undefined ? undefined : scale === 'rir' ? rpeToRir(rpe) : rpe);

/** The RPE to store for a value picked on the chosen scale. */
export const storedRpe = (scale: EffortScale, picked: number) => (scale === 'rir' ? rirToRpe(picked) : picked);
