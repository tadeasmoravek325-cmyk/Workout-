import type { Exercise, Settings, Workout, WorkoutSet } from '../types';
import { exerciseHistory, lastSession } from '../core/history';
import { isWorkingSet, workingSetCount, workoutVolume } from '../core/metrics';
import { rpeToRir } from '../core/effort';
import { targetForExercise } from '../core/progress/ranges';
import { fmtDuration, fmtNum, toDisplayWeight } from './format';
import { workoutDurationMs } from './calc';

const PHASE = { cut: 'cutting', maintain: 'maintaining', bulk: 'bulking' } as const;

function setText(s: WorkoutSet, ex: Exercise, unit: Settings['unit']): string {
  const w = toDisplayWeight(s.weight, unit);
  switch (ex.type) {
    case 'weight_reps':
      return `${fmtNum(w ?? 0)} ${unit} x ${s.reps ?? 0}`;
    case 'weighted_bodyweight':
      return w ? `BW +${fmtNum(w)} ${unit} x ${s.reps ?? 0}` : `BW x ${s.reps ?? 0}`;
    case 'assisted_bodyweight':
      return `BW -${fmtNum(w ?? 0)} ${unit} x ${s.reps ?? 0}`;
    case 'reps_only':
      return `${s.reps ?? 0} reps`;
    case 'duration':
      return `${s.durationSec ?? 0} s`;
    case 'distance_duration':
      return `${fmtNum(s.distance ?? 0, 2)} km in ${s.durationSec ?? 0} s`;
  }
}

const TAG: Record<string, string> = { warmup: 'warm-up', drop: 'drop set', failure: 'to failure' };

/** One set as "100 kg x 5 (RIR 2)", with its type when it is not a normal set. */
function setLine(s: WorkoutSet, ex: Exercise, unit: Settings['unit']): string {
  const extra = [TAG[s.type], s.rpe ? `RIR ${fmtNum(rpeToRir(s.rpe), 1)}` : ''].filter(Boolean);
  return setText(s, ex, unit) + (extra.length ? ` (${extra.join(', ')})` : '');
}

/**
 * Plain text describing a finished workout for pasting into an AI chat: context (goal, focus, body goal),
 * what was done set by set, how it compares with the last time, and the target range. English on purpose.
 */
export function aiSummary(w: Workout, older: Workout[], exMap: Map<string, Exercise>, settings: Settings): string {
  const unit = settings.unit;
  const date = new Date(w.startedAt).toISOString().slice(0, 10);
  const lines: string[] = [];
  lines.push(`Workout summary for analysis: ${w.name}${w.deload ? ' (deload)' : ''}, ${date}`);
  lines.push(
    [
      `Duration ${fmtDuration(workoutDurationMs(w))}`,
      `${workingSetCount(w)} working sets`,
      `volume ${fmtNum(toDisplayWeight(workoutVolume(w, exMap), unit), 0)} ${unit} (working sets only)`,
    ].join(', '),
  );
  lines.push(`Goal: ${settings.goal}; training focus: ${settings.trainingFocus ?? 'both'}; body goal: ${PHASE[settings.phase ?? 'maintain']}; experience: ${settings.experience}`);
  lines.push('RIR = reps left in reserve. Warm-up sets are listed but not counted. Drop sets count as working sets.');

  for (const we of w.exercises) {
    const ex = exMap.get(we.exerciseId);
    if (!ex) continue;
    const done = we.sets.filter((s) => s.done);
    if (!done.length) continue;
    lines.push('', ex.name);
    const target = targetForExercise(ex, settings);
    lines.push(`  Target: ${target.sets} sets of ${target.repMin}-${target.repMax} reps${target.rir !== undefined ? `, RIR ${target.rir}` : ''}`);
    done.forEach((s, i) => lines.push(`  ${i + 1}. ${setLine(s, ex, unit)}`));
    const prev = lastSession(exerciseHistory(older, we.exerciseId, exMap));
    if (prev) {
      const sets = prev.sets.filter(isWorkingSet);
      lines.push(`  Last time (${new Date(prev.date).toISOString().slice(0, 10)}${prev.deload ? ', deload' : ''}): ${sets.length ? sets.map((s) => setLine(s, ex, unit)).join('; ') : 'warm-ups only'}`);
    } else {
      lines.push('  Last time: no earlier data');
    }
    if (we.notes) lines.push(`  Note: ${we.notes}`);
  }
  if (w.notes) lines.push('', `Workout note: ${w.notes}`);
  return lines.join('\n');
}
