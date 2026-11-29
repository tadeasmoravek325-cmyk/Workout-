import { useState } from 'react';

/**
 * A whole-number field that keeps what you type while you type, so it can be emptied and retyped. A value is only passed on
 * when it is usable (at least `min`, no upper limit); leaving the field shows the saved value again.
 */
export function NumField({ label, value, min, on }: { label: string; value: number; min: number; on: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="stack" style={{ gap: 4, flex: 1 }}>
      <span className="tiny muted">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={draft ?? String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^0-9]/g, '');
          setDraft(raw);
          const v = Number(raw);
          if (raw !== '' && Number.isFinite(v) && v >= min) on(v);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
