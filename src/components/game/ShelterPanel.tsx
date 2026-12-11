import {
  installedEquipment,
  levelHigherBetter,
  salvageOf,
  temperatureLevel,
  type Level,
} from '@/engine';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { formatPercent, formatPower, formatTemperature } from '@/app/format';
import { Meter } from '@/components/common/Meter';
import { Panel } from '@/components/common/Panel';
import { Icon } from '@/components/icons/Icon';
import { EQUIPMENT_ICON } from '@/components/icons/equipmentIcons';
import { useT } from '@/i18n/useT';
import styles from './panels.module.css';

const POWER_LABEL = {
  normal: 'shelter.powerOk',
  limited: 'shelter.rationed',
  outage: 'shelter.outage',
} as const;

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
  const t = useT();
  const sh = game.shelter;
  const equipment = installedEquipment(game, content);
  return (
    <Panel label={t('shelter.title')} className={styles.panel}>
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
          title={t('shelter.powerDetail', {
            demand: formatPower(sh.power.demandW),
            supplied: formatPower(sh.power.suppliedW),
          })}
        >
          <Icon name="power" size={12} /> {t(POWER_LABEL[sh.power.status])}
        </span>
        {sh.power.solarW > 0 && (
          <span className={styles.tag}>
            <Icon name="solar" size={12} /> {formatPower(sh.power.solarW)}
          </span>
        )}
        {sh.generatorRunning && (
          <span className={styles.tag} data-tone="warn">
            <Icon name="generator" size={12} /> {formatPower(sh.power.generatorW)}
          </span>
        )}
        {salvageOf(sh).found.map((name, i) => (
          <span
            key={`${name}-${String(i)}`}
            className={styles.tag}
            title={t('shelter.foundOutside')}
          >
            <Icon name="hatch" size={12} /> {name.charAt(0).toUpperCase() + name.slice(1)}
          </span>
        ))}
        {game.expedition && game.status === 'running' && (
          <span className={styles.tag} data-tone="warn">
            <Icon name="hatch" size={12} /> {t('shelter.outside')}
          </span>
        )}
      </div>
      <div className={styles.rows}>
        <Meter
          variant="row"
          icon="thermometer"
          label={t('shelter.temperature')}
          display={formatTemperature(sh.temperatureC)}
          fill={(sh.temperatureC / 35) * 100}
          level={temperatureLevel(sh.temperatureC)}
        />
        <Meter
          variant="row"
          icon="air"
          label={t('shelter.airQuality')}
          display={formatPercent(sh.airQuality)}
          fill={sh.airQuality}
          level={levelHigherBetter(sh.airQuality, 65, 45, 30)}
        />
        <Meter
          variant="row"
          icon="humidity"
          label={t('shelter.humidity')}
          display={formatPercent(sh.humidity)}
          fill={sh.humidity}
          level={humidityLevel(sh.humidity)}
        />
        <Meter
          variant="row"
          icon="structure"
          label={t('shelter.structure')}
          display={formatPercent(sh.structural)}
          fill={sh.structural}
          level={levelHigherBetter(sh.structural, 75, 55, 35)}
        />
      </div>
      {equipment.length > 0 && (
        <ul className={styles.equipment} aria-label={t('shelter.installations')}>
          {equipment.map(({ definition, state, status }) => {
            const level: Level =
              status === 'failed' ? 'critical' : levelHigherBetter(state.condition, 60, 35, 15);
            return (
              <li
                key={definition.id}
                data-level={level}
                title={
                  status === 'failed'
                    ? t('shelter.itemOut', { name: definition.name })
                    : t('shelter.itemCondition', {
                        name: definition.name,
                        pct: formatPercent(state.condition),
                      })
                }
              >
                <Icon name={EQUIPMENT_ICON[definition.id]} size={18} />
                <span>
                  {status === 'failed' ? t('shelter.out') : formatPercent(state.condition)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
