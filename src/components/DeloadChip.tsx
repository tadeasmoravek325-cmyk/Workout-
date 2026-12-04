import { t } from '../i18n';

/** Marks a workout as a planned deload: lighter on purpose, so progress is not judged by it. */
export function DeloadChip({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ flex: 'none' }}>
      <button className={`chip ${on ? 'on' : ''}`} onClick={() => onChange(!on)} aria-pressed={on}>
        {t('Deload')}
      </button>
    </div>
  );
}
