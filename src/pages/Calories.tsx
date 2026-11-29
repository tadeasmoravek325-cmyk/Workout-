import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Dumbbell } from 'lucide-react';
import { useStore } from '../store/store';
import { calorieWeek, type CalorieDay } from '../core/calories';
import { startOfWeek } from '../lib/calc';
import { NumField } from '../components/NumField';
import { BackLabel, Sheet } from '../components/ui';
import { fmtDate } from '../lib/format';
import { t, tn } from '../i18n';

const kcal = (n: number) => `${Math.round(n).toLocaleString('en-GB')} kcal`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('en-GB')}`;

/** Weekly calories against a goal that rises on days with a workout or other activity. */
export default function Calories() {
  const navigate = useNavigate();
  const settings = useStore((s) => s.settings);
  const workouts = useStore((s) => s.workouts);
  const active = useStore((s) => s.active);
  const update = useStore((s) => s.updateSettings);
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<CalorieDay | null>(null);
  const [now] = useState(() => Date.now());

  const cal = settings.calories ?? {};
  const weekStart = useMemo(() => {
    const d = new Date(startOfWeek(now));
    d.setDate(d.getDate() + offset * 7);
    return d.getTime();
  }, [now, offset]);
  const week = useMemo(() => calorieWeek(cal, workouts, weekStart, now, active), [cal, workouts, weekStart, now, active]);
  const setCal = (patch: Partial<typeof cal>) => update({ calories: { ...cal, ...patch } });
  const setDay = (key: string, day: { eaten?: number; extra?: number }) => {
    const log = { ...(cal.log ?? {}) };
    if (day.eaten === undefined && !day.extra) delete log[key];
    else log[key] = { ...(day.eaten !== undefined ? { eaten: day.eaten } : {}), ...(day.extra ? { extra: day.extra } : {}) };
    setCal({ log });
  };

  const end = new Date(weekStart);
  end.setDate(end.getDate() + 6);
  const label = `${fmtDate(weekStart, { day: 'numeric', month: 'short' })} – ${fmtDate(end.getTime(), { day: 'numeric', month: 'short' })}`;
  const pct = week.trackedGoal > 0 ? Math.min(1, week.eaten / week.trackedGoal) : 0;

  return (
    <div className="page">
      <div className="page-header">
        <button className="back" onClick={() => navigate(-1)}>
          <BackLabel />
        </button>
      </div>
      <h1 style={{ fontSize: 24 }}>{t('Calories')}</h1>

      <div className="card mt">
        <div className="bold" style={{ marginBottom: 8 }}>{t('Goal')}</div>
        <div className="row" style={{ gap: 8 }}>
          <NumField label={t('Rest day (kcal)')} value={cal.goal ?? 0} min={0} on={(v) => setCal({ goal: v || undefined })} />
          <NumField label={t('Workout day bonus (kcal)')} value={cal.workoutBonus ?? 0} min={0} on={(v) => setCal({ workoutBonus: v || undefined })} />
        </div>
        <div className="tiny muted" style={{ marginTop: 6 }}>{t('Days with a finished workout get the bonus. For other activity add extra calories to that day.')}</div>
      </div>

      <div className="row between mt-l">
        <button className="icon-btn" onClick={() => setOffset((o) => o - 1)} aria-label={t('Previous week')}>
          <ChevronLeft size={18} />
        </button>
        <div className="bold">{offset === 0 ? t('This week') : label}</div>
        <button className="icon-btn" onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0} aria-label={t('Next week')}>
          <ChevronRight size={18} />
        </button>
      </div>
      {offset === 0 && <div className="tiny muted center">{label}</div>}

      {week.hasGoal ? (
        <div className="card mt">
          <div className="row between">
            <div>
              <div className="tiny muted">{t('Eaten')}</div>
              <div className="bold" style={{ fontSize: 24 }}>{kcal(week.eaten)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="tiny muted">{t('Goal for the week')}</div>
              <div className="bold" style={{ fontSize: 24 }}>{kcal(week.trackedGoal)}</div>
            </div>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: 'var(--card-2)', margin: '10px 0', overflow: 'hidden' }}>
            <div style={{ width: `${pct * 100}%`, height: '100%', background: week.remaining < 0 ? 'var(--danger)' : 'var(--accent)' }} />
          </div>
          <div className="small">
            {week.remaining >= 0
              ? t('{n} left this week.', { n: kcal(week.remaining) })
              : t('{n} over the weekly goal.', { n: kcal(-week.remaining) })}
            {week.perDayLeft !== null && week.remaining >= 0 && ` ${tn(week.daysLeft, 'About {k} for the {n} day left.', 'About {k} a day for the {n} days left.', { k: kcal(week.perDayLeft) })}`}
          </div>
          {week.loggedDays > 0 && (
            <div className="tiny muted" style={{ marginTop: 4 }}>
              {week.difference > 0
                ? t('Logged days are {n} over their goal.', { n: kcal(week.difference) })
                : week.difference < 0
                  ? t('Logged days are {n} under their goal.', { n: kcal(-week.difference) })
                  : t('Logged days are exactly on goal.')}
            </div>
          )}
          {week.missingDays > 0 && (
            <div className="tiny muted" style={{ marginTop: 4 }}>
              {tn(week.missingDays, '{n} earlier day without a log is not counted.', '{n} earlier days without a log are not counted.')}
            </div>
          )}
        </div>
      ) : (
        <div className="card mt small muted">{t('Set your rest-day goal above to see how the week goes.')}</div>
      )}

      <div className="list mt">
        {week.days.map((d) => (
          <button key={d.key} className="list-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => setEditing(d)}>
            <div className="grow">
              <div className="bold">
                {fmtDate(d.ts, { weekday: 'short', day: 'numeric', month: 'short' })} {d.isToday && <span className="badge">{t('today')}</span>}
              </div>
              <div className="tiny muted">
                {week.hasGoal ? `${t('Goal')} ${kcal(d.goal)}` : t('No goal set')}
                {d.hasWorkout && (
                  <span>
                    {' · '}
                    <Dumbbell size={11} style={{ verticalAlign: -1 }} /> {d.bonus > 0 ? `+${d.bonus}` : t('workout')}
                  </span>
                )}
                {d.extra > 0 && ` · +${d.extra} ${t('activity')}`}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="bold">{d.eaten !== undefined ? kcal(d.eaten) : d.isFuture ? '–' : t('log')}</div>
              {d.eaten !== undefined && week.hasGoal && (
                <div className={`tiny ${d.eaten > d.goal ? 'overload-down' : 'overload-up'}`}>{signed(d.eaten - d.goal)}</div>
              )}
            </div>
          </button>
        ))}
      </div>

      {editing && <DaySheet day={editing} bonus={cal.workoutBonus ?? 0} onClose={() => setEditing(null)} onSave={(v) => { setDay(editing.key, v); setEditing(null); }} />}
    </div>
  );
}

function DaySheet({ day, bonus, onClose, onSave }: { day: CalorieDay; bonus: number; onClose: () => void; onSave: (v: { eaten?: number; extra?: number }) => void }) {
  const [eaten, setEaten] = useState(day.eaten !== undefined ? String(day.eaten) : '');
  const [extra, setExtra] = useState(day.extra ? String(day.extra) : '');
  const digits = (s: string) => s.replace(/[^0-9]/g, '');
  return (
    <Sheet title={fmtDate(day.ts, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <label className="stack" style={{ gap: 4 }}>
          <span className="tiny muted">{t('Eaten (kcal)')}</span>
          <input type="text" inputMode="numeric" pattern="[0-9]*" value={eaten} onChange={(e) => setEaten(digits(e.target.value))} placeholder="0" autoFocus />
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="tiny muted">{t('Extra activity (kcal added to this day\'s goal)')}</span>
          <input type="text" inputMode="numeric" pattern="[0-9]*" value={extra} onChange={(e) => setExtra(digits(e.target.value))} placeholder="0" />
        </label>
        {day.hasWorkout && bonus > 0 && <div className="tiny muted">{t('A workout was done this day: +{n} kcal is already in the goal.', { n: bonus })}</div>}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary grow" onClick={() => onSave({ eaten: eaten === '' ? undefined : Number(eaten), extra: extra === '' ? undefined : Number(extra) })}>
            {t('Save')}
          </button>
          <button className="btn ghost" onClick={() => onSave({})}>
            {t('Clear day')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
