import { useEffect, useRef } from 'react';
import { Timer } from 'lucide-react';
import { useStore } from '../store/store';
import { useLocation, useNavigate } from 'react-router-dom';
import { beep, notify, vibrate } from '../lib/feedback';
import { ringBell } from '../lib/bell';
import { fmtClock } from '../lib/format';
import { useNow } from './ui';
import { t } from '../i18n';

/**
 * The rest countdown. During a workout it sits in the page header (`inline`), which stays at the top of the screen. A bar
 * fixed to the bottom drifted to the middle of the screen on iOS after the in-app number pad or the keyboard closed.
 * Everywhere else it is fixed above the bottom bar.
 */
export function RestTimerBar({ aboveNav, inline = false }: { aboveNav?: boolean; inline?: boolean }) {
  const rest = useStore((s) => s.rest);
  const settings = useStore((s) => s.settings);
  const adjust = useStore((s) => s.adjustRest);
  const stop = useStore((s) => s.stopRest);
  const now = useNow(250);
  const fired = useRef<number | null>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const left = rest ? (rest.endsAt - now) / 1000 : 0;

  useEffect(() => {
    if (!rest || left > 0 || fired.current === rest.endsAt) return;
    fired.current = rest.endsAt;
    // Only alert if we finished recently (not when reopening the app much later).
    if (now - rest.endsAt < 5000) {
      if (settings.sound) void ringBell(settings.bellVolume ?? 'loud').then((ok) => !ok && beep());
      if (settings.vibrate) vibrate();
      if (document.hidden) void notify(t('Rest is over'), t('Time for your next set.'));
    }
    stop();
  }, [rest, left, now, settings.sound, settings.vibrate, stop]);

  if (!rest || left <= 0) return null;
  const pct = Math.max(0, Math.min(1, left / rest.durationSec));
  return (
    <div
      className={`rest ${inline ? 'inline' : ''} ${left <= 5 ? 'ending' : ''}`}
      onClick={() => !inline && pathname !== '/workout' && navigate('/workout')}
      style={!inline && aboveNav ? { bottom: 'calc(var(--nav-h) + var(--safe-b) + 8px)', cursor: 'pointer' } : undefined}
    >
      <div className="bar" style={{ width: `${pct * 100}%` }} />
      <div className="content">
        <Timer size={20} className="accent" />
        <span className="time">{fmtClock(Math.ceil(left))}</span>
        <button className="btn sm" onClick={(e) => { e.stopPropagation(); adjust(-15); }}>
          −15
        </button>
        <button className="btn sm" onClick={(e) => { e.stopPropagation(); adjust(15); }}>
          +15
        </button>
        <button className="btn sm primary" onClick={(e) => { e.stopPropagation(); stop(); }}>
          {t('Skip')}
        </button>
      </div>
    </div>
  );
}
