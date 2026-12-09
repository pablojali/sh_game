import { crankBlocker, lanternCharge, maintenanceSuggestions, salvageOf } from '@/engine';
import type {
  DailyDecisions,
  MaintenanceTarget,
  SimulationContent,
  SimulationState,
} from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Panel } from '@/components/common/Panel';
import { Icon } from '@/components/icons/Icon';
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
    <Panel
      label="Orders"
      className={styles.panel}
      title="Orders apply from the next hour and stay in force until you change them."
    >
      <div className={styles.decisions}>
        <Segmented
          label="Food ration"
          icon="food"
          value={d.foodRation}
          options={opts.foodRation}
          onChange={(foodRation) => set({ foodRation })}
          disabled={disabled}
        />
        <Segmented
          label="Water per day"
          icon="water"
          value={d.waterRationL}
          options={opts.waterRationL}
          onChange={(waterRationL) => set({ waterRationL })}
          disabled={disabled}
        />
        <Segmented
          label="Activity"
          icon="activity"
          value={d.activity}
          options={opts.activity}
          onChange={(activity) => set({ activity })}
          disabled={disabled}
        />
        <Segmented
          label="Heating"
          icon="heating"
          value={d.heating}
          options={opts.heating}
          onChange={(heating) => set({ heating })}
          disabled={disabled}
        />
        {/* Only orders for equipment the shelter has. */}
        {game.shelter.equipment.ventilation.installed && (
          <Segmented
            label="Ventilation"
            icon="fan"
            value={d.ventilation}
            options={opts.ventilation}
            onChange={(ventilation) => set({ ventilation })}
            disabled={disabled}
          />
        )}
        {salvageOf(game.shelter).lantern && (
          <div className={styles.lantern}>
            <Segmented
              label={`Lantern · ${String(Math.ceil(lanternCharge(game.shelter, content)))} h left`}
              icon="power"
              value={d.lantern === false ? 'off' : 'on'}
              options={[
                { value: 'on', label: 'Lit' },
                { value: 'off', label: 'Out' },
              ]}
              onChange={(v) => set({ lantern: v === 'on' })}
              disabled={disabled}
            />
            <button
              type="button"
              className={styles.crank}
              disabled={disabled || crankBlocker(game, content) !== null}
              title={
                crankBlocker(game, content) ??
                `Crank it back to ${String(content.config.shelter.lantern.chargeHours)} hours of light (a little tiring).`
              }
              onClick={() => store.crankLantern()}
            >
              Crank
            </button>
          </div>
        )}
      </div>
      <label className={styles.label} title="2 hours each morning">
        <span>
          <Icon name="wrench" size={14} /> Maintenance
        </span>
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
          <strong>{suggestion.reason}</strong> → {targetLabel(suggestion.target)}
        </p>
      )}
    </Panel>
  );
}
