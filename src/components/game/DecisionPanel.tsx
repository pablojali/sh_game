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
import { useT } from '@/i18n/useT';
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
  const t = useT();
  const d = game.decisions;
  const opts = content.config.decisionOptions;
  const disabled = game.status !== 'running';
  const set = (patch: Partial<DailyDecisions>) => store.updateDecisions(patch);
  const suggestion = maintenanceSuggestions(game, content)[0];
  const targets: { value: MaintenanceTarget; label: string }[] = [
    { value: 'none', label: t('orders.noMaintenance') },
    { value: 'structure', label: t('orders.shoreUp') },
    ...content.catalog
      .filter((def) => def.maintainable && game.shelter.equipment[def.id].installed)
      .map((def) => ({ value: def.id as MaintenanceTarget, label: def.name })),
  ];
  const targetLabel = (target: MaintenanceTarget) =>
    targets.find((o) => o.value === target)?.label ?? target;

  return (
    <Panel label={t('orders.title')} className={styles.panel} title={t('orders.help')}>
      <div className={styles.decisions}>
        <Segmented
          label={t('orders.foodRation')}
          icon="food"
          value={d.foodRation}
          options={opts.foodRation}
          onChange={(foodRation) => set({ foodRation })}
          disabled={disabled}
        />
        <Segmented
          label={t('orders.waterPerDay')}
          icon="water"
          value={d.waterRationL}
          options={opts.waterRationL}
          onChange={(waterRationL) => set({ waterRationL })}
          disabled={disabled}
        />
        <Segmented
          label={t('orders.activity')}
          icon="activity"
          value={d.activity}
          options={opts.activity}
          onChange={(activity) => set({ activity })}
          disabled={disabled}
        />
        <Segmented
          label={t('orders.heating')}
          icon="heating"
          value={d.heating}
          options={opts.heating}
          onChange={(heating) => set({ heating })}
          disabled={disabled}
        />
        {/* Only orders for equipment the shelter has. */}
        {game.shelter.equipment.ventilation.installed && (
          <Segmented
            label={t('orders.ventilation')}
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
              label={t('orders.lantern', {
                hours: Math.ceil(lanternCharge(game.shelter, content)),
              })}
              icon="power"
              value={d.lantern === false ? 'off' : 'on'}
              options={[
                { value: 'on', label: t('orders.lit') },
                { value: 'off', label: t('orders.out') },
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
                t('orders.crankHint', { hours: content.config.shelter.lantern.chargeHours })
              }
              onClick={() => store.crankLantern()}
            >
              {t('orders.crank')}
            </button>
          </div>
        )}
      </div>
      <label className={styles.label} title={t('orders.maintenanceHint')}>
        <span>
          <Icon name="wrench" size={14} /> {t('orders.maintenance')}
        </span>
        <select
          className={styles.select}
          value={d.maintenanceTarget}
          disabled={disabled}
          onChange={(e) => set({ maintenanceTarget: e.target.value as MaintenanceTarget })}
        >
          {targets.map((target) => (
            <option key={target.value} value={target.value}>
              {target.label}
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
