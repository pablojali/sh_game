import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { canAfford, projectShelter, summarizeSelection, toggleItem } from '@/engine';
import { useGame, useGameStore } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import {
  formatCredits,
  formatEnergy,
  formatKcal,
  formatLiters,
  formatPower,
  randomSeed,
} from '@/app/format';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import type { EquipmentId } from '@/types/shelter.types';
import styles from './PreparePage.module.css';

export function PreparePage() {
  const store = useGameStore();
  const { game } = useGame();
  const navigate = useNavigate();
  const content = store.content;
  const [selection, setSelection] = useState<EquipmentId[]>([]);
  const [seedText, setSeedText] = useState(() => String(randomSeed()));
  const [confirming, setConfirming] = useState(false);

  const summary = useMemo(() => summarizeSelection(selection, content), [selection, content]);
  const projection = useMemo(() => projectShelter(selection, content), [selection, content]);
  const seed = Number.parseInt(seedText, 10);
  const seedValid = Number.isFinite(seed) && seed >= 0;
  const spentPct = (summary.spent / summary.budget) * 100;

  const start = () => {
    store.startNewGame(seed, selection);
    void navigate(ROUTES.play);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>Before the disaster</p>
        <h1 className={styles.title}>Prepare the shelter</h1>
        <p className={styles.lead}>
          You have {formatCredits(summary.budget)} to equip the shelter. Nothing here guarantees
          survival: every system has limits, dependencies and upkeep.
        </p>
        {game && game.status === 'running' && (
          <p className={styles.warning}>
            Starting a new game will replace your current saved game.
          </p>
        )}
      </header>

      <div className={styles.layout}>
        <section className={styles.catalog} aria-label="Equipment catalogue">
          {content.catalog.map((item) => {
            const selected = selection.includes(item.id);
            const affordable = canAfford(item.id, selection, content);
            return (
              <article key={item.id} className={styles.item} data-selected={selected}>
                <div className={styles.itemHead}>
                  <h2 className={styles.itemName}>{item.name}</h2>
                  <span className={styles.price}>{formatCredits(item.price)}</span>
                </div>
                <p className={styles.itemDesc}>{item.description}</p>
                <ul className={styles.effects}>
                  {item.effects.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
                <ul className={styles.limits}>
                  {item.limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <Button
                  variant={selected ? 'primary' : 'ghost'}
                  disabled={!selected && !affordable}
                  aria-pressed={selected}
                  onClick={() => setSelection((current) => toggleItem(item.id, current, content))}
                >
                  {selected ? 'Installed ✓' : affordable ? 'Install' : 'Over budget'}
                </Button>
              </article>
            );
          })}
        </section>

        <aside className={styles.sidebar}>
          <Panel label="Budget" className={styles.panel}>
            <dl className={styles.budget}>
              <dt>Initial budget</dt>
              <dd>{formatCredits(summary.budget)}</dd>
              <dt>Total spent</dt>
              <dd>{formatCredits(summary.spent)}</dd>
              <dt>Remaining</dt>
              <dd className={styles.remaining}>{formatCredits(summary.remaining)}</dd>
            </dl>
            <div className={styles.budgetBar}>
              <div style={{ width: `${Math.min(100, spentPct)}%` }} />
            </div>
          </Panel>

          <Panel label="Shelter configuration" className={styles.panel}>
            <div className={styles.schematic} aria-label="Shelter schematic">
              {content.catalog.map((item) => (
                <div
                  key={item.id}
                  className={styles.module}
                  data-on={selection.includes(item.id)}
                  data-category={item.category}
                >
                  {item.name}
                </div>
              ))}
            </div>
            <dl className={styles.projection}>
              <dt>Battery storage</dt>
              <dd>{formatEnergy(projection.batteryWh)}</dd>
              <dt>Solar peak</dt>
              <dd>{projection.solarPeakW ? formatPower(projection.solarPeakW) : '—'}</dd>
              <dt>Generator</dt>
              <dd>
                {projection.generatorW
                  ? `${formatPower(projection.generatorW)} · ${projection.fuelL} L fuel`
                  : '—'}
              </dd>
              <dt>Drinking water</dt>
              <dd>{formatLiters(projection.drinkingWaterL)}</dd>
              <dt>Stored water (untreated)</dt>
              <dd>{formatLiters(projection.storedWaterL)}</dd>
              <dt>Food</dt>
              <dd>{formatKcal(projection.foodKcal)}</dd>
              <dt>Medical units</dt>
              <dd>{projection.medicalUnits}</dd>
            </dl>
            <p className={styles.note}>
              The shelter always includes a basic battery, food store, small water reserve and an
              electric heater.
            </p>
          </Panel>

          <Panel label="Start" className={styles.panel}>
            <label className={styles.seed}>
              <span>World seed</span>
              <span className={styles.seedRow}>
                <input
                  inputMode="numeric"
                  value={seedText}
                  onChange={(e) => setSeedText(e.target.value.replace(/[^0-9]/g, ''))}
                  aria-invalid={!seedValid}
                />
                <Button
                  variant="ghost"
                  onClick={() => setSeedText(String(randomSeed()))}
                  aria-label="New random seed"
                >
                  ↻
                </Button>
              </span>
              <small>The same seed and choices always produce the same game.</small>
            </label>
            {!confirming ? (
              <Button disabled={!summary.valid || !seedValid} onClick={() => setConfirming(true)}>
                Confirm configuration
              </Button>
            ) : (
              <div
                className={styles.confirm}
                role="alertdialog"
                aria-label="Confirm shelter configuration"
              >
                <p>
                  Seal the shelter with {selection.length} installation
                  {selection.length === 1 ? '' : 's'} ({formatCredits(summary.spent)})? This cannot
                  be changed once the earthquake hits.
                </p>
                <div className={styles.confirmActions}>
                  <Button variant="ghost" onClick={() => setConfirming(false)}>
                    Back
                  </Button>
                  <Button onClick={start}>Seal and begin</Button>
                </div>
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
