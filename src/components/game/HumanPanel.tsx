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
import { useT } from '@/i18n/useT';
import styles from './panels.module.css';

export function HumanPanel({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const store = useGameStore();
  const t = useT();
  const human = game.human;
  const units = game.resources.medicalUnits;
  const blocker = medicalBlocker(game, content);
  return (
    <Panel label={t('survivor.title')} className={styles.panel}>
      <div className={styles.tags}>
        <span className={styles.tag}>
          {!human.alive
            ? t('survivor.deceased')
            : human.asleep
              ? t('survivor.asleep')
              : t('survivor.awake')}
        </span>
        {human.illness && (
          <span className={styles.tag} data-tone="danger">
            {human.illness.treated
              ? t('survivor.treated', { illness: human.illness.name })
              : human.illness.name}
          </span>
        )}
        {human.injury >= 1 && (
          <span className={styles.tag} data-tone="warn">
            {t('survivor.injured', { pct: Math.round(human.injury) })}
          </span>
        )}
      </div>
      <div className={styles.rows}>
        <Meter
          variant="row"
          icon="health"
          label={t('survivor.health')}
          display={formatPercent(human.health)}
          fill={human.health}
          level={levelHigherBetter(human.health, 70, 45, 25)}
        />
        <Meter
          variant="row"
          icon="water"
          label={t('survivor.hydration')}
          display={formatPercent(human.hydration)}
          fill={human.hydration}
          level={levelHigherBetter(human.hydration, 60, 40, 25)}
        />
        <Meter
          variant="row"
          icon="hunger"
          label={t('survivor.hunger')}
          display={formatPercent(human.hunger)}
          fill={human.hunger}
          level={levelLowerBetter(human.hunger, 45, 70, 90)}
        />
        <Meter
          variant="row"
          icon="energy"
          label={t('survivor.energy')}
          display={formatPercent(human.energy)}
          fill={human.energy}
          level={levelHigherBetter(human.energy, 50, 25, 10)}
        />
        <Meter
          variant="row"
          icon="fatigue"
          label={t('survivor.fatigue')}
          display={formatPercent(human.fatigue)}
          fill={human.fatigue}
          level={levelLowerBetter(human.fatigue, 50, 70, 88)}
        />
        <Meter
          variant="row"
          icon="physical"
          label={t('survivor.condition')}
          hint={t('survivor.conditionHint')}
          display={formatPercent(human.physicalCondition)}
          fill={human.physicalCondition}
          level={levelHigherBetter(human.physicalCondition, 55, 35, 15)}
        />
        <Meter
          variant="row"
          icon="thermometer"
          label={t('survivor.bodyTemp')}
          hint={t('survivor.bodyTempHint')}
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
          t('survivor.medicalHint', { amount: content.config.human.medical.manualHealthGain })
        }
        onClick={() => store.takeMedical()}
      >
        <Icon name="medical" size={16} />
        {t('survivor.useMedical', { count: units })}
      </button>
    </Panel>
  );
}
