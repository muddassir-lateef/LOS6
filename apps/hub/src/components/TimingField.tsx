// A number box for one broadcast timing (lib/limits.ts): shows the allowed range,
// pulls anything outside it back in, and saves when you leave the box or press Enter.

import { useEffect, useState } from "react";
import { clampTiming, describeTiming, rangeText, TIMING, type TimingKey } from "../lib/limits";

export function TimingField({ k, value, onCommit, label, compact }: { k: TimingKey; value: number; onCommit: (v: number) => void; label?: string; compact?: boolean }) {
  const t = TIMING[k];
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = clampTiming(k, v === "" ? 0 : v);
    setV(String(n));
    if (n !== value) onCommit(n);
  };
  return (
    <label className={`field tf${compact ? " tf-compact" : ""}`} title={`Allowed: ${rangeText(k)}`}>
      {label ?? t.label}
      <span className="tf-row">
        <input className="input mono" type="number" inputMode="numeric" min={"zero" in t ? 0 : t.min} max={t.max} value={v}
          onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commit())}
          aria-describedby={`tf-${k}`} />
        <span className="muted xs">{t.unit}</span>
      </span>
      <span id={`tf-${k}`} className="muted xs">{describeTiming(k, value)} · {rangeText(k)}</span>
    </label>
  );
}
