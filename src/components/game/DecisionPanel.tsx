import { maintenanceSuggestions } from '@/engine';
import type {
  DailyDecisions,
  MaintenanceTarget,
  SimulationContent,
  SimulationState,
} from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Panel } from '@/components/common/Panel';
import { Segmented } from './Segmented';
import styles from './panels.module.css';

export function DecisionPanel({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const store = useGameStore();
  const d = game.decisions;
  const opts = content.config.decisionOptions;
  const disabled = game.status !== 'running';
  const set = (patch: Partial<DailyDecisions>) => store.updateDecisions(patch);
  const suggestion = maintenanceSuggestions(game, content)[0];
  const targets: { value: MaintenanceTarget; label: string }[] = [
    { value: 'none', label: 'No maintenance' },
    { value: 'structure', label: 'Shore up the structure' },
    ...content.catalog
      .filter((def) => def.maintainable && game.shelter.equipment[def.id].installed)
      .map((def) => ({ value: def.id as MaintenanceTarget, label: def.name })),
  ];
  const targetLabel = (t: MaintenanceTarget) => targets.find((o) => o.value === t)?.label ?? t;

  return (
    <Panel label="Daily decisions" className={styles.panel}>
      <p className={styles.hint}>
        Orders apply from the next hour and stay in force until you change them.
      </p>
      <h3 className={styles.subhead}>Personal</h3>
      <div className={`${styles.grid} ${styles.two}`}>
        <Segmented
          label="Food ration"
          value={d.foodRation}
          options={opts.foodRation}
          onChange={(foodRation) => set({ foodRation })}
          disabled={disabled}
        />
        <Segmented
          label="Water per day"
          value={d.waterRationL}
          options={opts.waterRationL}
          onChange={(waterRationL) => set({ waterRationL })}
          disabled={disabled}
        />
        <Segmented
          label="Physical activity"
          value={d.activity}
          options={opts.activity}
          onChange={(activity) => set({ activity })}
          disabled={disabled}
        />
        <Segmented
          label="Sleep"
          value={d.sleep}
          options={opts.sleep}
          onChange={(sleep) => set({ sleep })}
          disabled={disabled}
        />
      </div>
      <h3 className={styles.subhead}>Shelter</h3>
      <div className={`${styles.grid} ${styles.two}`}>
        <Segmented
          label="Heating"
          value={d.heating}
          options={opts.heating}
          onChange={(heating) => set({ heating })}
          disabled={disabled}
        />
        <Segmented
          label="Ventilation"
          value={d.ventilation}
          options={opts.ventilation}
          onChange={(ventilation) => set({ ventilation })}
          disabled={disabled || !game.shelter.equipment.ventilation.installed}
        />
      </div>
      <label className={styles.label}>
        Maintenance (2 h each morning)
        <select
          className={styles.select}
          value={d.maintenanceTarget}
          disabled={disabled}
          onChange={(e) => set({ maintenanceTarget: e.target.value as MaintenanceTarget })}
        >
          {targets.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {suggestion && suggestion.target !== d.maintenanceTarget && (
        <p className={styles.hint}>
          Needs attention: <strong>{suggestion.reason}</strong> → {targetLabel(suggestion.target)}
        </p>
      )}
    </Panel>
  );
}
