import { logTimestamp, packWeight, tripSupplies } from '@/engine';
import type { ExpeditionObjective } from '@/types/config.types';
import type { SimulationContent, SimulationState, TripPlan } from '@/types/simulation.types';
import { OBJECTIVES, kcal, kg, liters } from './tripText';
import styles from './Trip.module.css';

/**
 * Before a trip: how long (fixed once the hatch closes behind the survivor), what for, and the
 * pack with the supplies every trip takes.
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
  const waterKg = supplies.waterL;
  const foodKg = supplies.foodKcal / cfg.foodKcalPerKg;
  const total = packWeight(supplies, content);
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

      <fieldset className={styles.group}>
        <legend>Backpack</legend>
        <ul className={styles.pack}>
          <li>
            <span>Drinking water · {liters(supplies.waterL)}</span>
            <span>{kg(waterKg)}</span>
          </li>
          <li>
            <span>Food ration · {kcal(supplies.foodKcal)}</span>
            <span>{kg(foodKg)}</span>
          </li>
        </ul>
        <Meter value={total} max={cfg.carryKg} />
        <p className={styles.note}>
          Taken from the shelter now and eaten on the way; what is left comes back. The free room is
          for what you find.
        </p>
      </fieldset>
    </div>
  );
}

/** Carried weight against the pack's capacity. */
export function Meter({ value, max }: { value: number; max: number }) {
  return (
    <div className={styles.meter}>
      <div className={styles.track} aria-hidden="true">
        <div style={{ width: `${String(Math.min(100, (value / max) * 100))}%` }} />
      </div>
      <span>
        {kg(value)} / {kg(max)}
      </span>
    </div>
  );
}
