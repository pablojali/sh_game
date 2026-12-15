import { useState, type ReactNode } from 'react';
import { SERIES_COLORS, type DailyStats } from './analytics';
import styles from './StudioPage.module.css';

export interface Series<K extends string> {
  key: K;
  label: string;
  color: string;
}

const W = 480;
const H = 230;
const PAD = { top: 12, right: 8, bottom: 26, left: 32 };
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** "Dec 11" from "2026-12-11". */
function shortDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1] ?? ''} ${String(d ?? '')}`;
}

/** A "nice" top for the y axis and its gridline step (whole numbers). */
function scale(max: number): { top: number; step: number } {
  const raw = Math.max(1, max) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((f) => f * pow).find((s) => s >= raw) ?? raw);
  return { top: Math.max(step, Math.ceil(Math.max(1, max) / step) * step), step };
}

/** Visits and games started per day, as grouped bars with a tooltip per day. */
export function DailyChart({ daily }: { daily: DailyStats[] }) {
  const series = [
    { key: 'visits', label: 'Visits', color: SERIES_COLORS[0] },
    { key: 'games', label: 'Games started', color: SERIES_COLORS[1] },
  ] as const;
  return (
    <DayBars
      rows={daily}
      series={series}
      label="Visits and games started per day, last 14 days"
      tip={(d) => [
        <>
          {d.visits} visits
          {d.newVisitors !== undefined && (
            <>
              {' '}
              ({d.newVisitors} new, {d.returning ?? 0} back)
            </>
          )}
        </>,
        <>{d.games} games started</>,
      ]}
    />
  );
}

/** Numbers per day as grouped bars (one per series) with a tooltip per day. */
export function DayBars<K extends string, T extends { day: string } & Record<K, number>>({
  rows: daily,
  series,
  label,
  tip,
}: {
  rows: T[];
  series: readonly Series<K>[];
  label: string;
  /** One line per series, in order, for the hovered day. */
  tip: (row: T) => ReactNode[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(0, ...daily.flatMap((d) => series.map((s) => d[s.key])));
  const { top, step } = scale(max);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, daily.length);
  const barW = Math.min(18, (slot - 8) / series.length);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const shown = hover === null ? null : daily[hover];

  return (
    <div className={styles.chart}>
      <div className={styles.legend}>
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div className={styles.chartBox}>
        <svg
          viewBox={`0 0 ${String(W)} ${String(H)}`}
          role="img"
          aria-label={label}
          onMouseLeave={() => setHover(null)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--color-border)"
                strokeWidth={v === 0 ? 1 : 0.5}
              />
              <text
                x={PAD.left - 6}
                y={y(v) + 3}
                textAnchor="end"
                fontSize="11"
                fill="var(--color-text-faint)"
              >
                {v}
              </text>
            </g>
          ))}
          {daily.map((d, i) => {
            const x0 = PAD.left + i * slot + slot / 2 - (series.length * (barW + 2) - 2) / 2;
            return (
              <g key={d.day}>
                {hover === i && (
                  <rect
                    x={PAD.left + i * slot + 2}
                    y={PAD.top}
                    width={slot - 4}
                    height={plotH}
                    fill="var(--color-surface-raised)"
                  />
                )}
                {series.map((s, k) => {
                  const v = d[s.key];
                  if (v <= 0) return null;
                  const h = plotH - (y(v) - PAD.top);
                  const r = Math.min(4, barW / 2, h);
                  const x = x0 + k * (barW + 2);
                  const yt = y(v);
                  const yb = y(0);
                  // Rounded top, square at the baseline.
                  return (
                    <path
                      key={s.key}
                      fill={s.color}
                      d={`M${String(x)},${String(yb)} V${String(yt + r)} Q${String(x)},${String(yt)} ${String(x + r)},${String(yt)} H${String(x + barW - r)} Q${String(x + barW)},${String(yt)} ${String(x + barW)},${String(yt + r)} V${String(yb)} Z`}
                    />
                  );
                })}
                {(i % 3 === (daily.length - 1) % 3 || daily.length <= 7) && (
                  <text
                    x={PAD.left + i * slot + slot / 2}
                    y={H - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--color-text-faint)"
                  >
                    {shortDay(d.day)}
                  </text>
                )}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={plotH + PAD.bottom}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
        {shown && hover !== null && (
          <div
            className={styles.chartTip}
            style={{
              left: `${String(((PAD.left + (hover + 0.5) * slot) / W) * 100)}%`,
            }}
          >
            <strong>{shortDay(shown.day)}</strong>
            {tip(shown).map((line, k) => (
              <span key={series[k]?.key ?? k}>
                <i style={{ background: series[k]?.color }} />
                {line}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
