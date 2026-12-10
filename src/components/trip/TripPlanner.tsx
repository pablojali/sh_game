import { logTimestamp, tripSupplies } from '@/engine';
import type { ExpeditionObjective } from '@/types/config.types';
import type { SimulationContent, SimulationState, TripPlan } from '@/types/simulation.types';
import { OBJECTIVES, kcal, liters } from './tripText';
import styles from './Trip.module.css';

/**
 * Before a trip: how long (fixed once the hatch closes behind the survivor) and what for. Every
 * trip takes the same supplies, all used up on the way.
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
  const cfg = content.config.expedition;
  const supplies = tripSupplies(content);
  const objectives = Object.keys(cfg.objectives) as ExpeditionObjective[];

  return (
    <div className={styles.planner}>
      <fieldset className={styles.group}>
        <legend>How long · no turning back</legend>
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
              <strong>{hours} h</strong>
              <span>back {logTimestamp(game.tick + hours, content).time}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>What for</legend>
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
              <strong>{OBJECTIVES[id].label}</strong>
              <span>{OBJECTIVES[id].text}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <p className={styles.note}>
        You take {liters(supplies.waterL)} of drinking water and a {kcal(supplies.foodKcal)} food
        ration from the shelter. They are all used up on the way.
      </p>
    </div>
  );
}
