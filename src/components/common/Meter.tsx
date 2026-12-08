import type { Level } from '@/engine';
import { Icon, type IconName } from '@/components/icons/Icon';
import styles from './Meter.module.css';

interface MeterProps {
  label: string;
  /** Text shown on the right, e.g. "72%". */
  display: string;
  /** Fill 0–100. */
  fill: number;
  level: Level;
  hint?: string;
  icon?: IconName;
  /** `row`: icon, label, bar and value on one line (compact dashboards). */
  variant?: 'stacked' | 'row';
}

export function Meter({
  label,
  display,
  fill,
  level,
  hint,
  icon,
  variant = 'stacked',
}: MeterProps) {
  const pct = Math.max(0, Math.min(100, fill));
  const bar = (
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
  );
  if (variant === 'row') {
    return (
      <div
        className={`${styles.meter} ${styles.rowVariant}`}
        data-level={level}
        title={hint ?? label}
      >
        {icon && <Icon name={icon} size={16} className={styles.icon} />}
        <span className={styles.label}>{label}</span>
        {bar}
        <span className={styles.value}>{display}</span>
      </div>
    );
  }
  return (
    <div className={styles.meter} data-level={level} title={hint}>
      <div className={styles.row}>
        <span className={styles.label}>
          {icon && <Icon name={icon} size={16} className={styles.icon} />}
          {label}
        </span>
        <span className={styles.value}>{display}</span>
      </div>
      {bar}
    </div>
  );
}
