import { levelHigherBetter, resourceView, type Level } from '@/engine';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { formatDays, formatEnergy, formatKcal, formatLiters, formatPercent } from '@/app/format';
import { Icon, type IconName } from '@/components/icons/Icon';
import styles from './panels.module.css';

interface Tile {
  icon: IconName;
  label: string;
  value: string;
  sub: string;
  fill: number;
  level: Level;
  hint?: string;
}

/** Horizontal strip of resource tiles shown under the shelter view. */
export function ResourcePanel({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const r = resourceView(game, content);
  const daysLeft = content.scenario.durationDays - game.tick / 24;
  const coverage = (days: number) => Math.min(100, (days / Math.max(1, daysLeft)) * 100);
  const tiles: Tile[] = [
    {
      icon: 'food',
      label: 'Food',
      value: formatKcal(r.foodKcal),
      sub: formatDays(r.foodDays),
      fill: coverage(r.foodDays),
      level: levelHigherBetter(coverage(r.foodDays), 90, 60, 25),
      hint: 'Days of food at the current ration',
    },
    {
      icon: 'water',
      label: 'Drinking',
      value: formatLiters(r.potableWaterL),
      sub: `of ${formatLiters(r.potableCapacityL)}`,
      fill: (r.potableWaterL / Math.max(1, r.potableCapacityL)) * 100,
      level: levelHigherBetter(
        (r.potableWaterL / Math.max(1, game.decisions.waterRationL)) * 10,
        30,
        15,
        5,
      ),
    },
    {
      icon: 'rawWater',
      label: 'Stored water',
      value: formatLiters(r.rawWaterL),
      sub: `${formatDays(r.waterDays)} total`,
      fill: (r.rawWaterL / Math.max(1, r.rawCapacityL)) * 100,
      level: levelHigherBetter(coverage(r.waterDays), 90, 60, 25),
      hint: 'Untreated water; total days of water at the current ration',
    },
    {
      icon: 'battery',
      label: 'Battery',
      value: formatPercent(r.batteryPercent),
      sub: formatEnergy(r.batteryWh),
      fill: r.batteryPercent,
      level: levelHigherBetter(r.batteryPercent, 50, 25, 8),
    },
    {
      icon: 'fuel',
      label: 'Fuel',
      value: formatLiters(r.fuelL),
      sub: 'generator',
      fill: Math.min(100, r.fuelL),
      level: r.fuelL > 10 ? 'good' : r.fuelL > 0 ? 'poor' : 'fair',
    },
    {
      icon: 'medical',
      label: 'Medical',
      value: String(r.medicalUnits),
      sub: 'units',
      fill: Math.min(100, r.medicalUnits * 10),
      level: r.medicalUnits > 2 ? 'good' : r.medicalUnits > 0 ? 'fair' : 'poor',
    },
  ];
  return (
    <ul className={styles.strip} aria-label="Resources">
      {tiles.map((t) => (
        <li key={t.label} data-level={t.level} title={t.hint ?? t.label}>
          <Icon name={t.icon} size={22} className={styles.stripIcon} />
          <span className={styles.stripText}>
            <span className={styles.stripLabel}>{t.label}</span>
            <strong>{t.value}</strong>
            <span className={styles.stripSub}>{t.sub}</span>
          </span>
          <span className={styles.stripBar}>
            <span style={{ width: `${Math.max(0, Math.min(100, t.fill))}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
