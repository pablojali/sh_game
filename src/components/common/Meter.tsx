import type { Level } from '@/engine';
import styles from './Meter.module.css';

interface MeterProps {
  label: string;
  /** Text shown on the right, e.g. "72%". */
  display: string;
  /** Fill 0–100. */
  fill: number;
  level: Level;
  hint?: string;
}

export function Meter({ label, display, fill, level, hint }: MeterProps) {
  const pct = Math.max(0, Math.min(100, fill));
  return (
    <div className={styles.meter} data-level={level} title={hint}>
      <div className={styles.row}>
        <span className={styles.label}>{label}</span>
        <span className={styles.value}>{display}</span>
      </div>
      <div
        className={styles.track}
        role="meter"
        aria-label={label}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={styles.fill} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
