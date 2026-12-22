import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Copy, Gauge, Crosshair, Dumbbell, Flame, Link2, ListPlus, NotebookPen, Pin, PlayCircle, Replace, Timer, Trash2, TrendingUp, TriangleAlert, Trophy, Unlink } from 'lucide-react';
import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Exercise, SetType, Settings, Workout, WorkoutExercise, WorkoutSet } from '../types';
import { newSet, newWorkoutExercise, useAllExercises, useExerciseMap, useStore } from '../store/store';
import {
  computeRecords,
  e1rm,
  targetSets,
  exerciseHistory,
  isWorkingSet,
  prefillSets,
  suggestNext,
  uid,
  warmupSets,
  type Session,
  type Suggestion,
} from '../lib/calc';
import { fmtClock, fmtNum, fromDisplayWeight, parseClock, toDisplayWeight } from '../lib/format';
import { findSubstitutes } from '../lib/substitutes';
import { askNotificationsOnce, unlockAudio } from '../lib/feedback';
import { haptic } from '../lib/celebrate';
import { plateCalc } from '../lib/calc';
import { isWeightRecord, liveRecord, setScore } from '../core/records';
import { PlateVisual } from './PlateVisual';
import { ExerciseAvatar, ExercisePicker } from './ExercisePicker';
import { NumInput, Sheet, toast, undoToast } from './ui';
import { BODY_PART_COLORS, BODY_PART_LABELS, EQUIPMENT_LABELS, youtubeSearchUrl } from '../data/exercises';
import { defaultFocus } from '../core/progress/engine';
import { targetForExercise } from '../core/progress/ranges';
import { repStatus, reviewSets } from '../core/progress/live';
import { currentExerciseId } from '../core/current';
import { effortOptions, effortValue, storedRpe, type EffortScale } from '../core/effort';
import { lastSession } from '../core/history';
import { t, tn } from '../i18n';

type Mutate = (fn: (w: Workout) => void) => void;

const SET_TYPES: SetType[] = ['normal', 'warmup', 'drop', 'failure'];
const SET_TYPE_LABEL: Record<SetType, string> = { normal: '', warmup: 'W', drop: 'D', failure: 'F' };
const SET_TYPE_NAME: Record<SetType, string> = {
  normal: 'Working set',
  warmup: 'Warm-up',
  drop: 'Drop set',
  failure: 'Failure',
};
const CONFIDENCE_LABEL = { low: 'low', medium: 'medium', high: 'high' } as const;
const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

function hasWeight(ex: Exercise) {
  return ex.type === 'weight_reps' || ex.type === 'weighted_bodyweight' || ex.type === 'assisted_bodyweight';
}
function hasReps(ex: Exercise) {
  return ex.type !== 'duration' && ex.type !== 'distance_duration';
}
function hasTime(ex: Exercise) {
  return ex.type === 'duration' || ex.type === 'distance_duration';
}

export function describeSet(s: Partial<WorkoutSet>, ex: Exercise, settings: Settings): string {
  const unit = settings.unit;
  const w = toDisplayWeight(s.weight, unit);
  switch (ex.type) {
    case 'weight_reps':
      return `${fmtNum(w ?? 0)} ${unit} × ${s.reps ?? 0}`;
    case 'weighted_bodyweight':
      return w ? `+${fmtNum(w)} ${unit} × ${s.reps ?? 0}` : tn(s.reps ?? 0, '{n} rep', '{n} reps');
    case 'assisted_bodyweight':
      return `−${fmtNum(w ?? 0)} ${unit} × ${s.reps ?? 0}`;
    case 'reps_only':
      return tn(s.reps ?? 0, '{n} rep', '{n} reps');
    case 'duration':
      return fmtClock(s.durationSec ?? 0);
    case 'distance_duration':
      return `${fmtNum(s.distance ?? 0, 2)} km · ${fmtClock(s.durationSec ?? 0)}`;
  }
}

function TimeInput({ value, onChange, placeholder }: { value?: number; onChange: (v?: number) => void; placeholder?: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      inputMode="numeric"
      placeholder={placeholder}
      value={text ?? (value ? fmtClock(value) : '')}
      onFocus={(e) => {
        setText(value ? fmtClock(value) : '');
        e.target.select();
      }}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseClock(e.target.value));
      }}
      onBlur={() => setText(null)}
    />
  );
}

export function WorkoutEditor({
  workout,
  mutate,
  live,
}: {
  workout: Workout;
  mutate: Mutate;
  live: boolean;
}) {
  const exMap = useExerciseMap();
  const allWorkouts = useStore((s) => s.workouts);
  const settings = useStore((s) => s.settings);
  const [picker, setPicker] = useState(false);
  const [reorder, setReorder] = useState<{ id: string; y: number } | null>(null);
  const [dropped, setDropped] = useState<string | null>(null);
  useFlip();

  // After a move, make sure the card that was moved is on screen.
  useLayoutEffect(() => {
    if (reorder || !dropped) return;
    const el = document.querySelector<HTMLElement>(`[data-card="${dropped}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 120 || r.top > window.innerHeight - 160) el.scrollIntoView({ block: 'center' });
    }
    const t = setTimeout(() => setDropped(null), 400);
    return () => clearTimeout(t);
  }, [reorder, dropped]);

  // History without this workout and without anything later than it (when editing an old workout).
  const history = useMemo(
    () => allWorkouts.filter((w) => w.id !== workout.id && w.startedAt < workout.startedAt),
    [allWorkouts, workout.id, workout.startedAt],
  );

  const addExercises = (ids: string[]) =>
    mutate((w) => {
      for (const id of ids) {
        const prev = lastSession(exerciseHistory(history, id));
        const ex = exMap.get(id);
        const we = newWorkoutExercise(id, prev ? Math.max(1, prev.sets.filter(isWorkingSet).length) : 3);
        we.sets = prefillSets(we.sets, prev);
        if (ex?.type === 'duration' || ex?.type === 'distance_duration') we.sets = we.sets.slice(0, prev ? we.sets.length : 1);
        w.exercises.push(we);
      }
    });

  // Opening a running workout lands on the exercise you are on, not at the top.
  const opened = useRef(false);
  useEffect(() => {
    if (!live || opened.current || !workout.exercises.length) return;
    opened.current = true;
    const id = currentExerciseId(workout);
    if (!id || workout.exercises[0].id === id) return;
    const go = () => document.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ block: 'start' });
    // After the cards have laid out.
    requestAnimationFrame(() => requestAnimationFrame(go));
  }, [live, workout]);

  return (
    <div>
      {workout.exercises.length === 0 && (
        <div className="empty">
          <Dumbbell size={36} className="muted" />
          <div style={{ marginTop: 8 }}>{t('Add your first exercise.')}</div>
        </div>
      )}
      {reorder && (
        <ReorderList
          workout={workout}
          exMap={exMap}
          startId={reorder.id}
          startY={reorder.y}
          onDone={(ids) => {
            setDropped(reorder.id);
            setReorder(null);
            if (ids)
              mutate((w) => {
                const byId = new Map(w.exercises.map((x) => [x.id, x]));
                const next = ids.map((id) => byId.get(id)).filter((x): x is WorkoutExercise => !!x);
                if (next.length === w.exercises.length) w.exercises = next;
              });
          }}
        />
      )}
      {workout.exercises.map((we, i) => {
        const ex = exMap.get(we.exerciseId);
        if (!ex) return null;
        return (
          <div key={we.id} data-card={we.id} className={dropped === we.id ? 'card-drop' : undefined}>
          <ExerciseCard
            we={we}
            ex={ex}
            index={i}
            workout={workout}
            history={history}
            mutate={mutate}
            live={live}
            settings={settings}
            onGrab={(y) => setReorder({ id: we.id, y })}
          />
          </div>
        );
      })}

      <button className="btn soft block mt-l" onClick={() => setPicker(true)}>
        + {t('Add exercise')}
      </button>

      <div className="field mt-l">
        <label>{t('Workout note')}</label>
        <textarea
          value={workout.notes ?? ''}
          placeholder={t('How did you feel? Sleep, energy…')}
          onChange={(e) => {
            const v = e.target.value;
            mutate((w) => {
              w.notes = v;
            });
          }}
        />
      </div>

      {picker && <ExercisePicker onClose={() => setPicker(false)} onPick={addExercises} />}
    </div>
  );
}

function ExerciseCard({
  we,
  ex,
  index,
  workout,
  history,
  mutate,
  live,
  settings,
  onGrab,
}: {
  we: WorkoutExercise;
  ex: Exercise;
  index: number;
  workout: Workout;
  history: Workout[];
  mutate: Mutate;
  live: boolean;
  settings: Settings;
  onGrab: (y: number) => void;
}) {
  const startRest = useStore((s) => s.startRest);
  const allEx = useAllExercises();
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<null | 'rest' | 'substitute' | 'warmup' | 'pin' | 'plates'>(null);
  const [swapAny, setSwapAny] = useState(false);
  const [platesKg, setPlatesKg] = useState<number | undefined>();
  const grab = useGrab(onGrab);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [menu]);
  const [justDone, setJustDone] = useState<string | null>(null);
  const [setIdx, setSetIdx] = useState<number | null>(null);
  const pinned = useStore((s) => s.exerciseNotes?.[ex.id]);
  const setExerciseNote = useStore((s) => s.setExerciseNote);
  const updateSettings = useStore((s) => s.updateSettings);
  // One switch for every exercise: show or hide the coach advice everywhere.
  const hiddenCoach = !!settings.hideCoach;
  const setCoachHidden = (hide: boolean) => updateSettings({ hideCoach: hide });
  const [pinDraft, setPinDraft] = useState('');

  const exMap = useExerciseMap();
  const sessions: Session[] = useMemo(() => exerciseHistory(history, ex.id, exMap), [history, ex.id, exMap]);
  const prev = lastSession(sessions);
  const records = useMemo(() => computeRecords(sessions), [sessions]);
  // Hard sets already done on this exercise's muscles: in the last 3 days, and earlier in this workout.
  const recentSets = useMemo(
    () => targetSets(ex, history, exMap, workout.startedAt - 72 * 3_600_000),
    [ex, history, exMap, workout.startedAt],
  );
  const sessionSets = targetSets(ex, [workout], exMap, -Infinity, we.id);
  const position = workout.exercises.findIndex((x) => x.id === we.id);
  const suggestion: Suggestion | null = useMemo(
    () => (live && settings.smartCoach ? suggestNext(ex, sessions, { recent: recentSets, session: sessionSets, position, focus: defaultFocus(settings), deload: workout.deload }, Date.now(), targetForExercise(ex, settings)) : null),
    [live, settings.smartCoach, settings.exerciseTargets, settings.trainingFocus, settings.goal, settings.phase, workout.deload, ex, sessions, recentSets, sessionSets, position],
  );

  const unit = settings.unit;
  const upd = (fn: (we: WorkoutExercise, w: Workout) => void) =>
    mutate((w) => {
      const target = w.exercises.find((x) => x.id === we.id);
      if (target) fn(target, w);
    });

  const supersetGroup = we.supersetId ? workout.exercises.filter((x) => x.supersetId === we.supersetId) : [];
  const isLastInSuperset = !we.supersetId || supersetGroup[supersetGroup.length - 1]?.id === we.id;

  const placeholderFor = (setIdx: number, s: WorkoutSet): Partial<WorkoutSet> => {
    const working = we.sets.slice(0, setIdx + 1).filter((x) => x.type === s.type).length - 1;
    const prevSame = prev?.sets.filter((x) => x.type === s.type)[working];
    if (suggestion && isWorkingSet(s) && s.type === 'normal') {
      return {
        weight: suggestion.weight ?? prevSame?.weight,
        reps: suggestion.setReps?.[working] ?? suggestion.reps ?? prevSame?.reps,
        durationSec: suggestion.durationSec ?? prevSame?.durationSec,
        distance: prevSame?.distance,
      };
    }
    return prevSame ?? {};
  };

  const completeSet = (setId: string) => {
    unlockAudio();
    if (live && settings.autoStartRest) askNotificationsOnce();
    const idx = we.sets.findIndex((s) => s.id === setId);
    const s = we.sets[idx];
    if (!s) return;
    if (s.done) {
      upd((x) => {
        x.sets[idx].done = false;
        x.sets[idx].completedAt = undefined;
      });
      return;
    }
    const ph = placeholderFor(idx, s);
    const filled: WorkoutSet = {
      ...s,
      weight: s.weight ?? (hasWeight(ex) ? ph.weight : undefined),
      reps: s.reps ?? (hasReps(ex) ? ph.reps : undefined),
      durationSec: s.durationSec ?? (hasTime(ex) ? ph.durationSec : undefined),
      distance: s.distance ?? (ex.type === 'distance_duration' ? ph.distance : undefined),
      done: true,
      completedAt: Date.now(),
    };
    if (hasReps(ex) && !filled.reps) return toast(t('Enter your reps'));
    if (hasTime(ex) && !filled.durationSec) return toast(t('Enter a time'));
    upd((x) => {
      x.sets[idx] = filled;
    });
    haptic(12);
    setJustDone(filled.id);
    setTimeout(() => setJustDone((j) => (j === filled.id ? null : j)), 700);
    if (!live) return;

    // Live PR check against history and sets already completed in this workout.
    if (sessions.length && isWorkingSet(filled) && (ex.type === 'weight_reps' || ex.type === 'weighted_bodyweight')) {
      const doneHere = workout.exercises
        .filter((x) => x.exerciseId === ex.id)
        .flatMap((x) => x.sets.filter((y) => y.done && y.id !== filled.id && isWorkingSet(y)));
      const w = filled.weight ?? 0;
      const one = e1rm(w, filled.reps ?? 0);
      const celebrate = () => haptic([30, 60, 30]);
      const hit = liveRecord(records, doneHere, filled);
      if (hit === 'weight') {
        toast(t('New PR · {exercise}: {weight} {unit}', { exercise: ex.name, weight: fmtNum(toDisplayWeight(w, unit)), unit }), 'pr', 4000);
        celebrate();
      } else if (hit === 'e1rm') {
        toast(t('New best est. 1RM · {exercise}: {weight} {unit}', { exercise: ex.name, weight: fmtNum(toDisplayWeight(one, unit)), unit }), 'pr', 4000);
        celebrate();
      }
    }
    if (settings.autoStartRest && isLastInSuperset) startRest(we.restSec ?? settings.defaultRestSec);
  };

  const applySuggestion = () => {
    if (!suggestion) return;
    upd((x) => {
      let n = -1;
      for (const s of x.sets) {
        if (s.type === 'normal') n++;
        if (s.done || s.type !== 'normal') continue;
        if (suggestion.weight !== undefined) s.weight = suggestion.weight;
        const reps = suggestion.setReps?.[n] ?? suggestion.reps;
        if (reps !== undefined) s.reps = reps;
        if (suggestion.durationSec !== undefined) s.durationSec = suggestion.durationSec;
      }
    });
  };

  const scale: EffortScale = settings.effortScale ?? 'rir';
  const target = targetForExercise(ex, settings);
  const review = useMemo(() => reviewSets(we.sets, target), [we.sets, target]);
  // What the sets done so far say, shown in the coach card and hidden with it.
  const liveNote = live ? review.message : null;
  const repOf = (s: WorkoutSet) => (s.reps ? repStatus(s.reps, target) : 'in');

  const workingWeight =
    we.sets.find((s) => s.type === 'normal' && s.weight)?.weight ?? suggestion?.weight ?? prev?.sets.find(isWorkingSet)?.weight ?? 0;

  const cols = [
    hasWeight(ex) && (ex.type === 'assisted_bodyweight' ? `−${unit}` : ex.type === 'weighted_bodyweight' ? `+${unit}` : unit),
    ex.type === 'distance_duration' && 'km',
    hasReps(ex) && t('Reps'),
    hasTime(ex) && t('Time'),
    hasReps(ex) && settings.showRpe && scale.toUpperCase(),
  ].filter(Boolean) as string[];

  const replaceWith = (alt: Exercise) => {
    // Start the new exercise from its own last session instead of the old one's weights.
    const last = lastSession(exerciseHistory(history, alt.id));
    upd((x) => {
      x.exerciseId = alt.id;
      for (const s of x.sets) if (!s.done) delete s.weight;
      x.sets = prefillSets(x.sets, last);
    });
    setSheet(null);
    setSwapAny(false);
    toast(t('Replaced with {exercise}', { exercise: alt.name }));
  };

  const deleteSet = (i: number) => {
    if (!we.sets[i]) return;
    upd((x) => {
      x.sets.splice(i, 1);
    });
  };

  // Swipe a set row to the left to delete it.
  const swipeStart = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const [swipe, setSwipe] = useState<{ id: string; dx: number; top: number; height: number; armed: boolean; leaving?: boolean } | null>(null);
  const armedRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  // The row resists: it moves at half the finger's speed until the finger is 60% of the way across, then follows freely.
  const SWIPE_RESIST = 0.5;
  const SWIPE_ARM = 0.6;
  // A swipe never outlives the touch: clear it however the touch ends, or if the page loses it.
  useEffect(() => {
    if (!swipe) return;
    const clear = () => {
      swipeStart.current = null;
      setSwipe((s) => (s?.leaving ? s : null));
    };
    const stale = setTimeout(clear, 4000);
    window.addEventListener('touchend', clear);
    window.addEventListener('touchcancel', clear);
    window.addEventListener('blur', clear);
    return () => {
      clearTimeout(stale);
      window.removeEventListener('touchend', clear);
      window.removeEventListener('touchcancel', clear);
      window.removeEventListener('blur', clear);
    };
  }, [swipe?.id]);
  const swipeHandlers = (id: string, i: number) => ({
    onTouchStart: (e: React.TouchEvent) => {
      const p = e.touches[0];
      swipeStart.current = { x: p.clientX, y: p.clientY, horizontal: null };
      armedRef.current = false;
    },
    onTouchMove: (e: React.TouchEvent) => {
      const st = swipeStart.current;
      if (!st) return;
      const p = e.touches[0];
      const dx = p.clientX - st.x;
      const dy = p.clientY - st.y;
      if (st.horizontal === null && Math.hypot(dx, dy) > 10) st.horizontal = Math.abs(dx) > Math.abs(dy) * 1.5;
      if (!st.horizontal) return;
      const row = e.currentTarget.getBoundingClientRect();
      const wrap = wrapRef.current?.getBoundingClientRect();
      const pull = Math.max(0, -dx);
      const arm = row.width * SWIPE_ARM;
      const shown = pull < arm ? pull * SWIPE_RESIST : arm * SWIPE_RESIST + (pull - arm);
      const armed = pull >= arm;
      if (armed && !armedRef.current) haptic(25);
      armedRef.current = armed;
      setSwipe({ id, dx: -shown, top: row.top - (wrap?.top ?? 0), height: row.height, armed });
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const st = swipeStart.current;
      swipeStart.current = null;
      const s = swipe;
      if (st?.horizontal && s && s.id === id && s.armed) {
        // Past the point of no return: slide the row off to the left, then remove it.
        const width = e.currentTarget.getBoundingClientRect().width;
        setSwipe({ ...s, dx: -width * 1.1, leaving: true });
        setTimeout(() => {
          setSwipe(null);
          if (we.sets[i]?.id === id) deleteSet(i);
        }, 200);
      } else setSwipe(null);
      armedRef.current = false;
    },
    onTouchCancel: () => {
      swipeStart.current = null;
      armedRef.current = false;
      setSwipe((s) => (s?.leaving ? s : null));
    },
  });

  let normalNo = 0;
  const allDone = we.sets.length > 0 && we.sets.every((s) => s.done);

  return (
    <div data-fliph={`h-${we.id}`} className={`ex-card ${we.supersetId ? 'superset' : ''} ${allDone ? 'complete' : ''}`}>
      <div className="row between">
        <span className="bp-dot" style={{ background: BODY_PART_COLORS[ex.bodyPart] }} />
        <Link to={`/exercises/${ex.id}`} className="ex-name grow ellipsis grab" {...grab}>
          {ex.name}
        </Link>
        {allDone && <span className="badge ok">{t('Done')}</span>}
        {we.supersetId && <span className="badge" style={{ color: 'var(--purple)' }}>{t('Superset')}</span>}
        {(suggestion || liveNote) && (
          <button
            className={`icon-btn ${hiddenCoach ? '' : 'accent'}`}
            onClick={() => setCoachHidden(!hiddenCoach)}
            aria-label={hiddenCoach ? t('Show coach advice') : t('Hide coach advice')}
            aria-pressed={!hiddenCoach}
          >
            <Crosshair size={18} />
          </button>
        )}
        <button className="icon-btn" onClick={() => setMenu(!menu)} aria-label={t('Exercise options')}>
          ⋯
        </button>
      </div>
      <div className="row small muted" style={{ gap: 12, marginTop: 2 }}>
        {live && (
          <button className="small muted" onClick={() => setSheet('rest')}>
            <Timer size={13} style={{ verticalAlign: '-2px' }} /> {we.restSec === 0 ? t('Rest off') : fmtClock(we.restSec ?? settings.defaultRestSec)}
          </button>
        )}
        {records.maxE1rm > 0 && <span>1RM ≈ {fmtNum(toDisplayWeight(records.maxE1rm, unit))} {unit}</span>}
      </div>

      {menu && (
        <div className="menu" ref={menuRef} onClick={() => setMenu(false)}>
          <button onClick={() => upd((x) => void (x.notes = x.notes ?? ''))}>
            <NotebookPen size={17} /> {t("Note for today")}
          </button>
          <button
            onClick={() => {
              setPinDraft(pinned ?? '');
              setSheet('pin');
            }}
          >
            <Pin size={17} /> {t('Pinned note')}
          </button>
          {ex.equipment === 'barbell' && <button onClick={() => { setPlatesKg(undefined); setSheet('plates'); }}>
              <Calculator size={17} /> {t('Plate calculator')}
            </button>}
          {hasWeight(ex) && ex.type === 'weight_reps' && <button onClick={() => setSheet('warmup')}>
              <Flame size={17} /> {t('Warm-up sets')}
            </button>}
          <button onClick={() => updateSettings({ showRpe: !settings.showRpe })}>
            <Gauge size={17} /> {settings.showRpe ? t('Hide {scale} column', { scale: scale.toUpperCase() }) : t('Log {scale} for sets', { scale: scale.toUpperCase() })}
          </button>
          <button onClick={() => setSheet('rest')}>
            <Timer size={17} /> {t('Set rest time')}
          </button>
          <a href={youtubeSearchUrl(ex)} target="_blank" rel="noreferrer">
            <PlayCircle size={17} /> {t('How to do it (video)')}
          </a>
          <button onClick={() => setSheet('substitute')}>
            <Replace size={17} /> {t('Replace exercise')}
          </button>
          {index < workout.exercises.length - 1 && !we.supersetId && (
            <button
              onClick={() =>
                mutate((w) => {
                  const a = w.exercises[index];
                  const b = w.exercises[index + 1];
                  const id = b.supersetId ?? uid();
                  a.supersetId = id;
                  b.supersetId = id;
                })
              }
            >
              <Link2 size={17} /> {t('Superset with next exercise')}
            </button>
          )}
          {we.supersetId && (
            <button
              onClick={() =>
                mutate((w) => {
                  const id = we.supersetId;
                  for (const x of w.exercises) if (x.supersetId === id) delete x.supersetId;
                })
              }
            >
              <Unlink size={17} /> {t('Remove superset')}
            </button>
          )}
          <button
            className="danger"
            onClick={() => {
              const copy = structuredClone(we);
              mutate((w) => {
                w.exercises = w.exercises.filter((x) => x.id !== we.id);
              });
              undoToast(t('{exercise} removed', { exercise: ex.name }), () =>
                mutate((w) => {
                  if (!w.exercises.some((x) => x.id === copy.id)) w.exercises.splice(Math.min(index, w.exercises.length), 0, copy);
                }),
              );
            }}
          >
            <Trash2 size={17} /> {t('Remove exercise')}
          </button>
        </div>
      )}

      {we.notes !== undefined && (
        <textarea
          className="mt"
          style={{ minHeight: 44 }}
          placeholder={t('Exercise note (seat setting, grip…)')}
          value={we.notes}
          onChange={(e) => {
            const v = e.target.value;
            upd((x) => {
              x.notes = v;
            });
          }}
        />
      )}

      {pinned && (
        <button
          className="sticky-note"
          style={{ width: 'calc(100% - 4px)', textAlign: 'left' }}
          onClick={() => {
            setPinDraft(pinned);
            setSheet('pin');
          }}
        >
          <Pin size={15} style={{ marginTop: 2 }} />
          <span className="grow">{pinned}</span>
        </button>
      )}

      {(suggestion || liveNote) && !hiddenCoach && (
        <div className={`coach ${suggestion?.kind === 'deload' ? 'deload' : ''}`}>
          <span className="coach-ico">
            {suggestion?.kind === 'deload' ? <TriangleAlert size={18} /> : suggestion?.kind === 'increase' ? <TrendingUp size={18} /> : <Crosshair size={18} />}
          </span>
          <div className="grow">
            {suggestion && (
              <>
                <div className="bold">
                  {t('Today:')}{' '}
                  {describeSet(
                    { weight: suggestion.weight, reps: suggestion.reps, durationSec: suggestion.durationSec },
                    ex,
                    settings,
                  )}
                </div>
                <div className="muted tiny">{suggestion.reason}</div>
                {suggestion.advice && (
                  <div className="muted tiny" style={{ marginTop: 2 }}>
                    {t('Confidence: {level}', { level: t(CONFIDENCE_LABEL[suggestion.advice.confidence]) })} ·{' '}
                    {tn(suggestion.advice.sessionsUsed, 'based on {n} session', 'based on {n} sessions')}
                    {/* The "RIR not logged" reminder is already in the confidence; the other warnings matter. */}
                    {suggestion.advice.warnings
                      .filter((w) => !w.startsWith('RIR was not logged'))
                      .map((w) => (
                        <div key={w}>{w}</div>
                      ))}
                  </div>
                )}
              </>
            )}
            {liveNote && (
              <div className={`tiny ${review.topOnEverySet ? 'accent' : 'muted'}`} style={{ marginTop: suggestion ? 6 : 0 }}>
                {liveNote}
              </div>
            )}
          </div>
          {suggestion && (
            <button className="btn sm soft" onClick={applySuggestion}>
              {t('Apply')}
            </button>
          )}
        </div>
      )}

      <div className="set-wrap" ref={wrapRef}>
      <table className="set-table">
        <thead>
          <tr>
            <th style={{ width: 34 }}>{t('Set')}</th>
            <th>{t('Previous')}</th>
            {cols.map((c) => (
              <th key={c} style={{ width: c === 'RPE' || c === 'RIR' ? 48 : undefined }}>
                {c}
              </th>
            ))}
            <th style={{ width: 36 }}>✓</th>
          </tr>
        </thead>
        <tbody>
          {we.sets.map((s, i) => {
            if (s.type === 'normal') normalNo++;
            const ph = placeholderFor(i, s);
            const prevSame = (() => {
              const n = we.sets.slice(0, i + 1).filter((x) => x.type === s.type).length - 1;
              return prev?.sets.filter((x) => x.type === s.type)[n];
            })();
            const setField = (patch: Partial<WorkoutSet>) =>
              upd((x) => {
                const cur = x.sets[i];
                const before = { weight: cur.weight, reps: cur.reps };
                Object.assign(cur, patch);
                // Following sets that still match this one (empty, or equal to its old value) take the new value;
                // propagation stops at the first set the user has set differently.
                if (cur.type !== 'normal') return;
                const follow = (field: 'weight' | 'reps', emptyFollows: boolean) => {
                  if (!(field in patch)) return;
                  for (const next of x.sets.slice(i + 1)) {
                    if (next.done || next.type !== 'normal') continue;
                    const v = next[field];
                    const follows = v === undefined ? emptyFollows : v === before[field];
                    if (!follows) break;
                    next[field] = patch[field];
                  }
                };
                follow('weight', true);
                follow('reps', false);
              });
            const isPr =
              s.done &&
              isWorkingSet(s) &&
              sessions.length > 0 &&
              ex.type === 'weight_reps' &&
              isWeightRecord(records, s);
            const perf = (() => {
              // A deload is lighter on purpose, so an arrow against the last session says nothing (a record still shows).
              if (!s.done || !prevSame || isPr || workout.deload) return 0;
              const a = setScore(ex.type, s);
              const b = setScore(ex.type, prevSame);
              return a > b + 1e-6 ? 1 : a < b - 1e-6 ? -1 : 0;
            })();
            return (
              <tr
                key={s.id}
                data-flip={`set-${s.id}`}
                className={`${s.done ? 'done' : ''} ${justDone === s.id ? 'just-done' : ''} ${swipe?.id === s.id ? (swipe.leaving ? 'leaving' : 'swiping') : ''}`}
                style={swipe?.id === s.id ? { transform: `translateX(${swipe.dx}px)` } : undefined}
                {...swipeHandlers(s.id, i)}
              >
                <td>
                  <button
                    className={`set-type ${s.type}`}
                    aria-label={t('Set {n}: {type}. Options', { n: SET_TYPE_LABEL[s.type] || normalNo, type: t(SET_TYPE_NAME[s.type]) })}
                    onClick={() => setSetIdx(i)}
                  >
                    {SET_TYPE_LABEL[s.type] || normalNo}
                  </button>
                </td>
                <td>
                  <span
                    className="prev"
                    onClick={() => prevSame && !s.done && setField({ ...prevSame, id: s.id, type: s.type, done: false })}
                  >
                    {prevSame ? describeSet(prevSame, ex, settings) : '—'}
                    {isPr && (
                      <span className="perf up">
                        <Trophy size={11} />
                      </span>
                    )}
                    {perf === 1 && <span className="perf up">▲</span>}
                    {perf === -1 && <span className="perf down">▼</span>}
                  </span>
                </td>
                {hasWeight(ex) && (
                  <td>
                    <NumInput
                      ariaLabel={t('Weight')}
                      keypad={{
                        kind: 'weight',
                        step: unit === 'kg' ? 2.5 : 5,
                      }}
                      value={toDisplayWeight(s.weight, unit)}
                      placeholder={ph.weight !== undefined ? fmtNum(toDisplayWeight(ph.weight, unit)) : ''}
                      onChange={(v) => setField({ weight: fromDisplayWeight(v, unit) })}
                    />
                  </td>
                )}
                {ex.type === 'distance_duration' && (
                  <td>
                    <NumInput
                      ariaLabel={t('Distance')}
                      keypad={{ kind: 'distance', step: 0.5 }}
                      value={s.distance}
                      placeholder={ph.distance !== undefined ? fmtNum(ph.distance, 2) : ''}
                      onChange={(v) => setField({ distance: v })}
                    />
                  </td>
                )}
                {hasReps(ex) && (
                  <td className={live && s.done && isWorkingSet(s) && s.type !== 'drop' ? `rep-${repOf(s)}` : undefined}>
                    <NumInput
                      ariaLabel={t('Reps')}
                      keypad={{ kind: 'reps', step: 1, rpe: s.rpe, onRpe: (v) => setField({ rpe: v }) }}
                      value={s.reps}
                      placeholder={ph.reps !== undefined ? String(ph.reps) : ''}
                      onChange={(v) => setField({ reps: v === undefined ? undefined : Math.round(v) })}
                    />
                  </td>
                )}
                {hasTime(ex) && (
                  <td>
                    <TimeInput
                      value={s.durationSec}
                      placeholder={ph.durationSec ? fmtClock(ph.durationSec) : '0:00'}
                      onChange={(v) => setField({ durationSec: v })}
                    />
                  </td>
                )}
                {hasReps(ex) && settings.showRpe && (
                  <td>
                    <select
                      className="rpe-select"
                      aria-label={scale.toUpperCase()}
                      value={effortValue(scale, s.rpe) ?? ''}
                      onChange={(e) => setField({ rpe: e.target.value === '' ? undefined : storedRpe(scale, Number(e.target.value)) })}
                    >
                      <option value="">–</option>
                      {effortOptions(scale, s.rpe).map((r) => (
                        <option key={r} value={r}>
                          {fmtNum(r, 1)}
                        </option>
                      ))}
                    </select>
                  </td>
                )}
                <td>
                  <button className={`check ${s.done ? 'on' : ''}`} onClick={() => completeSet(s.id)} aria-label={t('Done')}>
                    <Check size={18} strokeWidth={3.5} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {swipe && swipe.dx < -4 && (
        <div
          className={`swipe-del ${swipe.armed ? 'armed' : ''}`}
          style={{ top: swipe.top, height: swipe.height, width: Math.max(0, -swipe.dx) }}
        >
          <Trash2 size={18} /> {t('Delete')}
        </div>
      )}
      </div>

      <button
        className="btn sm block mt"
        data-flip={`addset-${we.id}`}
        onClick={() =>
          upd((x) => {
            x.sets.push(newSet(x.sets[x.sets.length - 1]));
          })
        }
      >
        + {t('Add set')}
      </button>

      {setIdx !== null && we.sets[setIdx] && (
        <Sheet title={t('Set {n}', { n: setIdx + 1 })} onClose={() => setSetIdx(null)}>
          <div className="small muted" style={{ marginBottom: 10 }}>
            {t('Set type')}
          </div>
          <div className="set-menu-types">
            {SET_TYPES.map((st) => (
              <button
                key={st}
                className={we.sets[setIdx].type === st ? 'on' : ''}
                onClick={() => {
                  upd((x) => {
                    x.sets[setIdx].type = st;
                  });
                  setSetIdx(null);
                }}
              >
                <span className="t">{SET_TYPE_LABEL[st] || '1'}</span>
                {t(SET_TYPE_NAME[st])}
              </button>
            ))}
          </div>
          <div className="stack mt-l">
            <button
              className="btn block"
              onClick={() => {
                const i = setIdx;
                upd((x) => {
                  const copy = { ...x.sets[i], id: uid(), done: false };
                  x.sets.splice(i + 1, 0, copy);
                });
                setSetIdx(null);
              }}
            >
              <Copy size={18} /> {t('Duplicate set')}
            </button>
            <button
              className="btn danger block"
              onClick={() => {
                deleteSet(setIdx);
                setSetIdx(null);
              }}
            >
              <Trash2 size={18} /> {t('Delete set')}
            </button>
          </div>
        </Sheet>
      )}

      {sheet === 'rest' && (
        <Sheet title={t('Rest after each set')} onClose={() => setSheet(null)}>
          <div className="grid-3">
            {REST_OPTIONS.map((sec) => (
              <button
                key={sec}
                className={`btn ${(we.restSec ?? settings.defaultRestSec) === sec ? 'primary' : ''}`}
                onClick={() => {
                  upd((x) => {
                    x.restSec = sec;
                  });
                  setSheet(null);
                }}
              >
                {sec === 0 ? t('Off') : fmtClock(sec)}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {sheet === 'pin' && (
        <Sheet
          title={t('Pinned note')}
          onClose={() => setSheet(null)}
          action={
            <button
              className="btn ghost"
              onClick={() => {
                setExerciseNote(ex.id, pinDraft);
                setSheet(null);
              }}
            >
              {t('Save')}
            </button>
          }
        >
          <p className="small muted" style={{ marginTop: 0 }}>
            {t('Shows up every time you do {exercise}. Great for machine settings, grip or form cues.', { exercise: ex.name })}
          </p>
          <textarea autoFocus value={pinDraft} onChange={(e) => setPinDraft(e.target.value)} placeholder={t('e.g. Seat on 4, shoulder-width grip')} />
          <div className="grid-2 mt">
            <button
              className="btn danger"
              onClick={() => {
                setExerciseNote(ex.id, '');
                setSheet(null);
              }}
            >
              {t('Unpin')}
            </button>
            <button
              className="btn primary"
              onClick={() => {
                setExerciseNote(ex.id, pinDraft);
                setSheet(null);
              }}
            >
              {t('Save')}
            </button>
          </div>
        </Sheet>
      )}

      {sheet === 'plates' && (
        <Sheet title={t('Plate calculator')} onClose={() => { setSheet(null); setPlatesKg(undefined); }}>
          {(() => {
            const target = platesKg ?? we.sets.find((x) => !x.done && x.weight)?.weight ?? workingWeight;
            const res = plateCalc(target, settings.barWeightKg, settings.plates);
            const per = res.perSide.map((p) => Math.round((toDisplayWeight(p, unit) ?? 0) * 100) / 100);
            return (
              <div className="center">
                <div className="num-xl" style={{ fontSize: 36 }}>
                  {fmtNum(toDisplayWeight(target, unit))} {unit}
                </div>
                <PlateVisual plates={per} />
                <div className="small muted">{t('Per side')}</div>
                <div className="bold" style={{ fontSize: 18 }}>
                  {per.length ? per.map((p) => fmtNum(p, 2)).join(' + ') : t('Just the bar')}
                </div>
                {res.remainder > 0.01 && (
                  <div className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>
                    {t('Closest possible: {weight} {unit}', { weight: fmtNum(toDisplayWeight(res.achieved, unit)), unit })}
                  </div>
                )}
              </div>
            );
          })()}
        </Sheet>
      )}

      {sheet === 'warmup' && (
        <WarmupSheet
          workingKg={workingWeight}
          settings={settings}
          onClose={() => setSheet(null)}
          onAdd={(sets) => {
            upd((x) => {
              x.sets = [
                ...sets.map((ws) => ({ id: uid(), type: 'warmup' as const, weight: ws.weight, reps: ws.reps, done: false })),
                ...x.sets.filter((y) => y.type !== 'warmup' || y.done),
              ];
            });
            setSheet(null);
          }}
        />
      )}

      {sheet === 'substitute' && (
        <Sheet title={t('Replace {exercise}', { exercise: ex.name })} onClose={() => setSheet(null)}>
          <p className="small muted" style={{ marginTop: 0 }}>
            {t('Machine taken? These exercises work the same muscles.')}
          </p>
          <button className="btn block" onClick={() => setSwapAny(true)}>
            <ListPlus size={18} /> {t('Choose any exercise')}
          </button>
          <div className="list mt">
            {findSubstitutes(ex, allEx).map((alt) => (
              <button key={alt.id} className="list-item" onClick={() => replaceWith(alt)}>
                <ExerciseAvatar ex={alt} />
                <div className="grow">
                  <div className="bold">{alt.name}</div>
                  <div className="small muted">
                    {BODY_PART_LABELS[alt.bodyPart]} · {EQUIPMENT_LABELS[alt.equipment]}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {swapAny && (
        <ExercisePicker
          multi={false}
          title={t('Replace {exercise}', { exercise: ex.name })}
          onClose={() => setSwapAny(false)}
          onPick={([id]) => {
            const alt = allEx.find((x) => x.id === id);
            if (alt) replaceWith(alt);
          }}
        />
      )}
    </div>
  );
}

function WarmupSheet({
  workingKg,
  settings,
  onClose,
  onAdd,
}: {
  workingKg: number;
  settings: Settings;
  onClose: () => void;
  onAdd: (sets: { weight: number; reps: number }[]) => void;
}) {
  const unit = settings.unit;
  const [target, setTarget] = useState<number | undefined>(toDisplayWeight(workingKg, unit) || undefined);
  const kg = fromDisplayWeight(target, unit) ?? 0;
  const sets = warmupSets(kg, settings.barWeightKg, unit === 'kg' ? 2.5 : 5 * 0.45359237);
  return (
    <Sheet title={t('Warm-up sets')} onClose={onClose}>
      <div className="field">
        <label>{t('Working weight ({unit})', { unit })}</label>
        <NumInput value={target} onChange={setTarget} placeholder={t('e.g. 100')} />
      </div>
      <div className="list mt">
        {sets.map((s, i) => (
          <div key={i} className="list-item">
            <span className="set-type warmup" style={{ display: 'grid', placeItems: 'center' }}>
              W
            </span>
            <div className="grow bold">
              {fmtNum(toDisplayWeight(s.weight, unit))} {unit} × {s.reps}
            </div>
            <span className="small muted">{Math.round((s.weight / kg) * 100)} %</span>
          </div>
        ))}
        {!sets.length && <div className="empty">
            {t('Enter a working weight heavier than the bar ({weight} {unit}).', { weight: fmtNum(toDisplayWeight(settings.barWeightKg, unit)), unit })}
          </div>}
      </div>
      <button className="btn primary block mt" disabled={!sets.length} onClick={() => onAdd(sets)}>
        {t('Add warm-up')}
      </button>
    </Sheet>
  );
}

const ROW_H = 48;
const HOLD_MS = 280;

/**
 * Smooth layout changes: remembers where every `data-flip` element is and, when the next render moves one
 * (a set was deleted, a card grew), slides it from the old position to the new one instead of jumping.
 */
function useFlip() {
  const last = useRef(new Map<string, number>());
  const heights = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, number>();
    document.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.height) return;
      const key = el.dataset.flip!;
      const top = r.top + window.scrollY;
      next.set(key, top);
      const was = last.current.get(key);
      if (was !== undefined && !reduced && Math.abs(was - top) > 1 && Math.abs(was - top) < 700) {
        el.animate([{ transform: `translateY(${was - top}px)` }, { transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out' });
      }
    });
    last.current = next;

    // Cards that grew or shrank: animate the box itself so rows sliding inside never poke out of it.
    const nextH = new Map<string, number>();
    document.querySelectorAll<HTMLElement>('[data-fliph]').forEach((el) => {
      const h = el.getBoundingClientRect().height;
      if (!h) return;
      const key = el.dataset.fliph!;
      nextH.set(key, h);
      const was = heights.current.get(key);
      if (was !== undefined && !reduced && Math.abs(was - h) > 1 && Math.abs(was - h) < 700) {
        el.style.overflow = 'hidden';
        const a = el.animate([{ height: `${was}px` }, { height: `${h}px` }], { duration: 220, easing: 'ease-out' });
        a.onfinish = a.oncancel = () => (el.style.overflow = '');
      }
    });
    heights.current = nextH;
  });
}

/** Press and hold an exercise name to pick the card up; moving first means the user is scrolling. */
function useGrab(onGrab: (y: number) => void) {
  const st = useRef<{ timer?: number; x: number; y: number; grabbed: boolean }>({ x: 0, y: 0, grabbed: false });
  const clear = () => {
    window.clearTimeout(st.current.timer);
    st.current.timer = undefined;
  };
  useEffect(() => clear, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      clear();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* not supported */
      }
      const y = e.clientY;
      st.current.x = e.clientX;
      st.current.y = y;
      st.current.grabbed = false;
      st.current.timer = window.setTimeout(() => {
        st.current.grabbed = true;
        haptic(15);
        onGrab(y);
      }, HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (st.current.timer && Math.hypot(e.clientX - st.current.x, e.clientY - st.current.y) > 8) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onClick: (e: React.MouseEvent) => {
      if (st.current.grabbed) e.preventDefault();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** Collapsed list of exercise names; the grabbed row follows the finger and the others slide out of the way. */
function ReorderList({
  workout,
  exMap,
  startId,
  startY,
  onDone,
}: {
  workout: Workout;
  exMap: Map<string, Exercise>;
  startId: string;
  startY: number;
  onDone: (ids: string[] | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const baseIds = useMemo(() => workout.exercises.map((x) => x.id), [workout.exercises]);
  const [pointerY, setPointerY] = useState(startY);
  const idsRef = useRef(baseIds);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const move = (e: PointerEvent) => {
      setPointerY(e.clientY);
    };
    const end = (cancel: boolean) => () =>
      doneRef.current(cancel || idsRef.current.join() === baseIds.join() ? null : idsRef.current);
    const up = end(false);
    const cancel = end(true);
    const block = (e: TouchEvent) => e.preventDefault();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', block, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', block);
    };
  }, [baseIds]);

  const n = baseIds.length;
  // The list is built around the finger: the held exercise's row starts exactly where the finger is and the
  // others sit above and below it in their current order. Nothing on the page scrolls. Rows that start
  // off-screen come into view by holding the finger near the top or bottom edge, which slides the list.
  const [top, setTop] = useState(() => startY - baseIds.indexOf(startId) * ROW_H - ROW_H / 2);
  const topRef = useRef(top);
  const pointerRef = useRef(startY);
  pointerRef.current = pointerY;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const vh = window.innerHeight;
      const y = pointerRef.current;
      let next = topRef.current;
      if (y < 110 && next < 70) next += Math.min(10, (110 - y) / 6 + 2);
      else if (y > vh - 110 && next + baseIds.length * ROW_H > vh - 30) next -= Math.min(10, (y - (vh - 110)) / 6 + 2);
      if (next !== topRef.current) {
        topRef.current = next;
        setTop(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [baseIds.length]);
  const dragTop = Math.min(Math.max(pointerY - top - ROW_H / 2, 0), (n - 1) * ROW_H);
  const target = Math.min(n - 1, Math.max(0, Math.round(dragTop / ROW_H)));
  const order = baseIds.filter((id) => id !== startId);
  order.splice(target, 0, startId);
  idsRef.current = order;
  const lastSlot = useRef(baseIds.indexOf(startId));
  useEffect(() => {
    if (lastSlot.current !== target) {
      lastSlot.current = target;
      haptic(8);
    }
  }, [target]);

  return (
    <div className="reorder-layer">
    <div ref={box} className="reorder" style={{ height: n * ROW_H, top }}>
      {workout.exercises.map((we) => {
        const ex = exMap.get(we.exerciseId);
        const dragging = we.id === startId;
        return (
          <div
            key={we.id}
            className={`reorder-row ${dragging ? 'lifted' : ''}`}
            style={{ height: ROW_H - 8, transform: `translateY(${dragging ? dragTop : order.indexOf(we.id) * ROW_H}px)` }}
          >
            <span className="bp-dot" style={{ background: ex ? BODY_PART_COLORS[ex.bodyPart] : undefined }} />
            <span className="ex-name grow ellipsis">{ex?.name ?? ''}</span>
            <span className="muted small">{we.sets.length}×</span>
          </div>
        );
      })}
    </div>
    </div>
  );
}
