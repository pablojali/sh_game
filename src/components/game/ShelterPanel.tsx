import { installedEquipment, levelHigherBetter, temperatureLevel, type Level } from '@/engine';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { formatPercent, formatPower, formatTemperature } from '@/app/format';
import { Meter } from '@/components/common/Meter';
import { Panel } from '@/components/common/Panel';
import styles from './panels.module.css';

const POWER_LABEL = { normal: 'Normal', limited: 'Rationed', outage: 'Outage' } as const;

function humidityLevel(h: number): Level {
  return h >= 30 && h <= 65 ? 'good' : h <= 75 ? 'fair' : h <= 85 ? 'poor' : 'critical';
}

export function ShelterPanel({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const sh = game.shelter;
  const equipment = installedEquipment(game, content);
  return (
    <Panel label="Shelter" className={styles.panel}>
      <div className={styles.tags}>
        <span
          className={styles.tag}
          data-tone={
            sh.power.status === 'normal'
              ? undefined
              : sh.power.status === 'limited'
                ? 'warn'
                : 'danger'
          }
        >
          Power: {POWER_LABEL[sh.power.status]}
        </span>
        {sh.generatorRunning && (
          <span className={styles.tag} data-tone="warn">
            Generator running
          </span>
        )}
        {sh.leakRateLph > 0 && (
          <span className={styles.tag} data-tone="danger">
            Leak {sh.leakRateLph} L/h
          </span>
        )}
      </div>
      <div className={styles.grid}>
        <Meter
          label="Temperature"
          display={formatTemperature(sh.temperatureC)}
          fill={(sh.temperatureC / 35) * 100}
          level={temperatureLevel(sh.temperatureC)}
        />
        <Meter
          label="Air quality"
          display={formatPercent(sh.airQuality)}
          fill={sh.airQuality}
          level={levelHigherBetter(sh.airQuality, 65, 45, 30)}
        />
        <Meter
          label="Humidity"
          display={formatPercent(sh.humidity)}
          fill={sh.humidity}
          level={humidityLevel(sh.humidity)}
        />
        <Meter
          label="Structure"
          display={formatPercent(sh.structural)}
          fill={sh.structural}
          level={levelHigherBetter(sh.structural, 75, 55, 35)}
        />
      </div>
      <dl className={styles.facts}>
        <dt>Solar</dt>
        <dd>{formatPower(sh.power.solarW)}</dd>
        <dt>Generator</dt>
        <dd>{formatPower(sh.power.generatorW)}</dd>
        <dt>Demand / supplied</dt>
        <dd>
          {formatPower(sh.power.demandW)} / {formatPower(sh.power.suppliedW)}
        </dd>
      </dl>

      <h3 className={styles.subhead}>Installations</h3>
      {equipment.length === 0 ? (
        <p className={styles.hint}>
          No installations. Only the base shelter systems are available.
        </p>
      ) : (
        <ul className={styles.equipment}>
          {equipment.map(({ definition, state, status }) => (
            <li key={definition.id}>
              <Meter
                label={definition.name}
                display={status === 'failed' ? 'OUT OF SERVICE' : formatPercent(state.condition)}
                fill={state.condition}
                level={
                  status === 'failed' ? 'critical' : levelHigherBetter(state.condition, 60, 35, 15)
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
