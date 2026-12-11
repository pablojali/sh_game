import { logTimestamp } from '@/engine';
import type { ExpeditionObjective } from '@/types/config.types';
import type { SimulationContent, SimulationState, TripPlan } from '@/types/simulation.types';
import { useT } from '@/i18n/useT';
import { objectiveText } from './tripText';
import styles from './Trip.module.css';

/**
 * Before a trip: how long (fixed once the hatch closes behind the survivor) and what for. Trips take
 * nothing from the shelter's stores.
 */
export function TripPlanner({
  game,
  content,
  plan,
  onChange,
}: {
  game: SimulationState;
  content: SimulationContent;
  plan: TripPlan;
  onChange: (plan: TripPlan) => void;
}) {
  const t = useT();
  const cfg = content.config.expedition;
  const objectives = Object.keys(cfg.objectives) as ExpeditionObjective[];

  return (
    <div className={styles.planner}>
      <fieldset className={styles.group}>
        <legend>{t('trip.howLong')}</legend>
        <div className={styles.choices} role="radiogroup">
          {cfg.durations.map((hours) => (
            <button
              key={hours}
              type="button"
              role="radio"
              aria-checked={plan.hours === hours}
              className={styles.choice}
              onClick={() => onChange({ ...plan, hours })}
            >
              <strong>{t('trip.hours', { hours })}</strong>
              <span>
                {t('trip.backAt', { time: logTimestamp(game.tick + hours, content).time })}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{t('trip.whatFor')}</legend>
        <div className={styles.choices} role="radiogroup">
          {objectives.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={plan.objective === id}
              className={styles.choice}
              data-wide="yes"
              onClick={() => onChange({ ...plan, objective: id })}
            >
              <strong>{objectiveText(id).label}</strong>
              <span>{objectiveText(id).text}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <p className={styles.note}>{t('trip.takeNothing')}</p>
    </div>
  );
}
