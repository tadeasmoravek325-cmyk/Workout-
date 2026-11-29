import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { useStore } from '../store/store';
import { useLocation, useNavigate } from 'react-router-dom';
import { beep, notify, vibrate } from '../lib/feedback';
import { fmtClock } from '../lib/format';
import { useNow } from './ui';
import { t } from '../i18n';

/**
 * iOS can leave a fixed element away from the bottom after the keyboard or the in-app pad closes: the layout viewport
 * keeps a stale size while the visible area is back to full. This returns how many pixels the bottom edge of what you
 * see is below (positive) or above (negative) the bottom edge fixed elements are laid out against, so the bar can be
 * moved back. It is 0 when the two agree, which is the normal case.
 */
function useViewportShift(): number {
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      const s = Math.round(vv.offsetTop + vv.height - window.innerHeight);
      setShift(Math.abs(s) < 2 ? 0 : s);
    };
    sync();
    const again = () => {
      sync();
      // The browser settles a moment after the keyboard closes.
      setTimeout(sync, 150);
      setTimeout(sync, 600);
    };
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    window.addEventListener('focusout', again);
    window.addEventListener('pageshow', again);
    window.addEventListener('orientationchange', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      window.removeEventListener('focusout', again);
      window.removeEventListener('pageshow', again);
      window.removeEventListener('orientationchange', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);
  return shift;
}

export function RestTimerBar({ aboveNav }: { aboveNav: boolean }) {
  const shift = useViewportShift();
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
      if (settings.sound) beep();
      if (settings.vibrate) vibrate();
      if (document.hidden) void notify(t('Rest is over'), t('Time for your next set.'));
    }
    stop();
  }, [rest, left, now, settings.sound, settings.vibrate, stop]);

  if (!rest || left <= 0) return null;
  const pct = Math.max(0, Math.min(1, left / rest.durationSec));
  return (
    <div
      className={`rest ${left <= 5 ? 'ending' : ''}`}
      onClick={() => pathname !== '/workout' && navigate('/workout')}
      style={{ ...(aboveNav ? { bottom: 'calc(var(--nav-h) + var(--safe-b) + 8px)', cursor: 'pointer' } : {}), ...(shift ? { transform: `translateY(${shift}px)` } : {}) }}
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
