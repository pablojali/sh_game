import {
  bodyTemperatureLevel,
  levelHigherBetter,
  levelLowerBetter,
  medicalBlocker,
} from '@/engine';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Icon } from '@/components/icons/Icon';
import { formatPercent, formatTemperature } from '@/app/format';
import { Meter } from '@/components/common/Meter';
import { Panel } from '@/components/common/Panel';
import styles from './panels.module.css';

export function HumanPanel({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const store = useGameStore();
  const human = game.human;
  const units = game.resources.medicalUnits;
  const blocker = medicalBlocker(game, content);
  return (
    <Panel label="Survivor" className={styles.panel}>
      <div className={styles.tags}>
        <span className={styles.tag}>
          {!human.alive ? 'Deceased' : human.asleep ? 'Asleep' : 'Awake'}
        </span>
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
      </div>
      <div className={styles.rows}>
        <Meter
          variant="row"
          icon="health"
          label="Health"
          display={formatPercent(human.health)}
          fill={human.health}
          level={levelHigherBetter(human.health, 70, 45, 25)}
        />
        <Meter
          variant="row"
          icon="water"
          label="Hydration"
          display={formatPercent(human.hydration)}
          fill={human.hydration}
          level={levelHigherBetter(human.hydration, 60, 40, 25)}
        />
        <Meter
          variant="row"
          icon="hunger"
          label="Hunger"
          display={formatPercent(human.hunger)}
          fill={human.hunger}
          level={levelLowerBetter(human.hunger, 45, 70, 90)}
        />
        <Meter
          variant="row"
          icon="energy"
          label="Energy"
          display={formatPercent(human.energy)}
          fill={human.energy}
          level={levelHigherBetter(human.energy, 50, 25, 10)}
        />
        <Meter
          variant="row"
          icon="fatigue"
          label="Fatigue"
          display={formatPercent(human.fatigue)}
          fill={human.fatigue}
          level={levelLowerBetter(human.fatigue, 50, 70, 88)}
        />
        <Meter
          variant="row"
          icon="physical"
          label="Condition"
          hint="Physical condition"
          display={formatPercent(human.physicalCondition)}
          fill={human.physicalCondition}
          level={levelHigherBetter(human.physicalCondition, 55, 35, 15)}
        />
        <Meter
          variant="row"
          icon="thermometer"
          label="Body temp."
          hint="Body temperature"
          display={formatTemperature(human.bodyTemperature)}
          fill={((human.bodyTemperature - 33) / 8) * 100}
          level={bodyTemperatureLevel(human.bodyTemperature)}
        />
      </div>
      <button
        type="button"
        className={styles.outside}
        disabled={blocker !== null}
        title={
          blocker ??
          `Treats any untreated illness or wound and restores ${String(content.config.human.medical.manualHealthGain)} health.`
        }
        onClick={() => store.takeMedical()}
      >
        <Icon name="medical" size={16} />
        Use medical unit ({units})
      </button>
    </Panel>
  );
}
