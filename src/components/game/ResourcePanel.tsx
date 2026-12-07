import { levelHigherBetter, resourceView } from '@/engine';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { formatDays, formatEnergy, formatKcal, formatLiters, formatPercent } from '@/app/format';
import { Meter } from '@/components/common/Meter';
import { Panel } from '@/components/common/Panel';
import styles from './panels.module.css';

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
  return (
    <Panel label="Resources" className={styles.panel}>
      <div className={styles.grid}>
        <Meter
          label="Food"
          display={`${formatKcal(r.foodKcal)} · ${formatDays(r.foodDays)}`}
          fill={coverage(r.foodDays)}
          level={levelHigherBetter(coverage(r.foodDays), 90, 60, 25)}
          hint="Days of food at the current ration"
        />
        <Meter
          label="Drinking water"
          display={`${formatLiters(r.potableWaterL)} / ${formatLiters(r.potableCapacityL)}`}
          fill={(r.potableWaterL / r.potableCapacityL) * 100}
          level={levelHigherBetter(
            (r.potableWaterL / Math.max(1, game.decisions.waterRationL)) * 10,
            30,
            15,
            5,
          )}
        />
        <Meter
          label="Stored water (untreated)"
          display={`${formatLiters(r.rawWaterL)} · ${formatDays(r.waterDays)} total`}
          fill={(r.rawWaterL / Math.max(1, r.rawCapacityL)) * 100}
          level={levelHigherBetter(coverage(r.waterDays), 90, 60, 25)}
          hint="Total days of water (drinking + stored) at the current ration"
        />
        <Meter
          label="Battery"
          display={`${formatPercent(r.batteryPercent)} · ${formatEnergy(r.batteryWh)}`}
          fill={r.batteryPercent}
          level={levelHigherBetter(r.batteryPercent, 50, 25, 8)}
        />
      </div>
      <dl className={styles.facts}>
        <dt>Battery capacity</dt>
        <dd>{formatEnergy(r.batteryCapacityWh)}</dd>
        <dt>Medical units</dt>
        <dd>{r.medicalUnits}</dd>
        <dt>Fuel</dt>
        <dd>{formatLiters(r.fuelL)}</dd>
      </dl>
    </Panel>
  );
}
