import { bodyTemperatureLevel, levelHigherBetter, levelLowerBetter } from '@/engine';
import type { HumanState } from '@/types/human.types';
import { formatPercent, formatTemperature } from '@/app/format';
import { Meter } from '@/components/common/Meter';
import { Panel } from '@/components/common/Panel';
import styles from './panels.module.css';

export function HumanPanel({ human }: { human: HumanState }) {
  return (
    <Panel label="Survivor" className={styles.panel}>
      <div className={styles.tags}>
        <span className={styles.tag}>{human.asleep ? 'Asleep' : 'Awake'}</span>
        {human.illness && (
          <span className={styles.tag} data-tone="danger">
            {human.illness.name}
            {human.illness.treated ? ' · treated' : ''}
          </span>
        )}
        {human.injury >= 1 && (
          <span className={styles.tag} data-tone="warn">
            Injured {Math.round(human.injury)}%
          </span>
        )}
        {!human.alive && (
          <span className={styles.tag} data-tone="danger">
            Deceased
          </span>
        )}
      </div>
      <div className={styles.grid}>
        <Meter
          label="Health"
          display={formatPercent(human.health)}
          fill={human.health}
          level={levelHigherBetter(human.health, 70, 45, 25)}
        />
        <Meter
          label="Hydration"
          display={formatPercent(human.hydration)}
          fill={human.hydration}
          level={levelHigherBetter(human.hydration, 60, 40, 25)}
        />
        <Meter
          label="Hunger"
          display={formatPercent(human.hunger)}
          fill={human.hunger}
          level={levelLowerBetter(human.hunger, 45, 70, 90)}
        />
        <Meter
          label="Energy"
          display={formatPercent(human.energy)}
          fill={human.energy}
          level={levelHigherBetter(human.energy, 50, 25, 10)}
        />
        <Meter
          label="Fatigue"
          display={formatPercent(human.fatigue)}
          fill={human.fatigue}
          level={levelLowerBetter(human.fatigue, 50, 70, 88)}
        />
        <Meter
          label="Physical condition"
          display={formatPercent(human.physicalCondition)}
          fill={human.physicalCondition}
          level={levelHigherBetter(human.physicalCondition, 55, 35, 15)}
        />
        <Meter
          label="Body temperature"
          display={formatTemperature(human.bodyTemperature)}
          fill={((human.bodyTemperature - 33) / 8) * 100}
          level={bodyTemperatureLevel(human.bodyTemperature)}
        />
      </div>
    </Panel>
  );
}
