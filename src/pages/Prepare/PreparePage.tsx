import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  canAfford,
  onSale,
  projectShelter,
  summarizeSelection,
  toggleItem,
  withIncluded,
} from '@/engine';
import { contentByScenario, scenarioList } from '@/data/content';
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
import { Icon, type IconName } from '@/components/icons/Icon';
import { EQUIPMENT_ICON } from '@/components/icons/equipmentIcons';
import { ShelterView } from '@/components/shelter/ShelterView';
import { useBilling } from '@/app/player/playerContext';
import { previewShelterModel } from '@/components/shelter/shelterViewModel';
import type { EquipmentDefinition, EquipmentId } from '@/types/shelter.types';
import type { Gender } from '@/types/simulation.types';
import { useT } from '@/i18n/useT';
import styles from './PreparePage.module.css';

/** Must match the compact media query in PreparePage.module.css. */
const COMPACT = '(max-height: 520px)';

export function PreparePage() {
  const [params] = useSearchParams();
  const scenarioId = params.get('scenario') ?? '';
  const gender = params.get('survivor') === 'female' ? 'female' : 'male';
  const scenario = scenarioList.find((s) => s.id === scenarioId && s.available);
  const content = contentByScenario[scenarioId];
  const { locked } = useBilling();
  if (!scenario || !content) return <Navigate to={ROUTES.newGame} replace />;
  // Not bought yet: back to choosing, where the full game is offered.
  if (locked(scenarioId))
    return <Navigate to={`${ROUTES.newGame}?scenario=${scenarioId}`} replace />;
  return <Preparation scenarioId={scenarioId} scenarioName={scenario.name} gender={gender} />;
}

function Preparation({
  scenarioId,
  scenarioName,
  gender,
}: {
  scenarioId: string;
  scenarioName: string;
  gender: Gender;
}) {
  const store = useGameStore();
  const { game } = useGame();
  const navigate = useNavigate();
  const t = useT();
  const content = store.contentOf(scenarioId);
  const [selection, setSelection] = useState<EquipmentId[]>([]);
  const [focused, setFocused] = useState<EquipmentId>(content.catalog[0]?.id ?? 'solarPanels');
  const [seedText, setSeedText] = useState(() => String(randomSeed()));
  const [confirming, setConfirming] = useState(false);
  /** Short screens (a phone sideways) pick the items first, then review the shelter. */
  const [step, setStep] = useState<'items' | 'review'>('items');

  const summary = useMemo(() => summarizeSelection(selection, content), [selection, content]);
  const projection = useMemo(() => projectShelter(selection, content), [selection, content]);
  const model = useMemo(
    () => previewShelterModel(withIncluded(selection, content), content, gender),
    [selection, content, gender],
  );
  const detail = content.catalog.find((c) => c.id === focused);
  const seed = Number.parseInt(seedText, 10);
  const seedValid = Number.isFinite(seed) && seed >= 0;
  const spentPct = (summary.spent / summary.budget) * 100;

  const stats: { icon: IconName; label: string; value: string }[] = [
    { icon: 'battery', label: t('prepare.battery'), value: formatEnergy(projection.batteryWh) },
    {
      icon: 'solar',
      label: t('prepare.solarPeak'),
      value: projection.solarPeakW ? formatPower(projection.solarPeakW) : '—',
    },
    {
      icon: 'generator',
      label: t('prepare.generator'),
      value: projection.generatorW ? `${formatPower(projection.generatorW)}` : '—',
    },
    { icon: 'fuel', label: t('prepare.fuel'), value: formatLiters(projection.fuelL) },
    {
      icon: 'water',
      label: t('prepare.drinkingWater'),
      value: formatLiters(projection.drinkingWaterL),
    },
    {
      icon: 'rain',
      label: t('prepare.rain'),
      value: projection.rainStormLPerDay ? formatLiters(projection.rainStormLPerDay) : '—',
    },
    { icon: 'food', label: t('prepare.food'), value: formatKcal(projection.foodKcal) },
    { icon: 'medical', label: t('prepare.medicalUnits'), value: String(projection.medicalUnits) },
  ];

  /** Days a food or water pack lasts at the default ration. */
  const packDays = (item: EquipmentDefinition) => {
    const d = content.config.defaultDecisions;
    const kcal = item.params.kcal ?? 0;
    const liters = item.params.liters ?? 0;
    const days = kcal
      ? kcal / (d.foodRation * content.config.human.nutrition.fullRationKcalPerDay)
      : liters / d.waterRationL;
    return t('prepare.packDays', { count: Math.round(days / 10) * 10 });
  };

  const renderTile = (item: EquipmentDefinition, tier: boolean) => {
    const selected = selection.includes(item.id);
    const affordable = canAfford(item.id, selection, content);
    return (
      <button
        key={item.id}
        type="button"
        className={tier ? `${styles.tile} ${styles.tierTile}` : styles.tile}
        data-selected={selected}
        data-focused={focused === item.id}
        aria-pressed={selected}
        disabled={!selected && !affordable}
        onMouseEnter={() => setFocused(item.id)}
        onFocus={() => setFocused(item.id)}
        onClick={() => {
          setFocused(item.id);
          setSelection((current) => toggleItem(item.id, current, content));
        }}
      >
        <span className={styles.tick} aria-hidden="true">
          {selected && <Icon name="check" size={14} />}
        </span>
        {tier ? (
          <>
            <span className={styles.tileName}>{item.name.split(' · ')[1] ?? item.name}</span>
            <span className={styles.tierDays}>{packDays(item)}</span>
          </>
        ) : (
          <>
            <Icon name={EQUIPMENT_ICON[item.id]} size={34} className={styles.tileIcon} />
            <span className={styles.tileName}>{item.name}</span>
          </>
        )}
        <span className={styles.tilePrice}>
          {!selected && !affordable ? t('prepare.overBudget') : formatCredits(item.price)}
        </span>
      </button>
    );
  };

  const start = () => {
    store.startNewGame(seed, selection, gender, scenarioId);
    void navigate(ROUTES.play);
  };

  return (
    <div className={styles.page} data-step={step}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={() => {
            if (step === 'review' && window.matchMedia(COMPACT).matches) {
              setStep('items');
              setConfirming(false);
              return;
            }
            void navigate(
              `${ROUTES.newGame}?scenario=${scenarioId}&step=survivor&survivor=${gender}`,
            );
          }}
          aria-label={t('common.back')}
        >
          <Icon name="back" size={22} />
        </button>
        <div className={styles.heading}>
          <p className={styles.kicker}>{t('prepare.step3', { scenario: scenarioName })}</p>
          <h1 className={styles.title}>{t('prepare.title')}</h1>
        </div>
        <div className={styles.budget} aria-label={t('prepare.budget')}>
          <div>
            <span>{t('prepare.budget')}</span>
            <strong>{formatCredits(summary.budget)}</strong>
          </div>
          <div>
            <span>{t('prepare.spent')}</span>
            <strong>{formatCredits(summary.spent)}</strong>
          </div>
          <div>
            <span>{t('prepare.remaining')}</span>
            <strong className={styles.remaining}>{formatCredits(summary.remaining)}</strong>
          </div>
          <div className={styles.budgetBar}>
            <div style={{ width: `${Math.min(100, spentPct)}%` }} />
          </div>
        </div>
        <Button className={styles.next} onClick={() => setStep('review')}>
          {t('common.continue')}
        </Button>
      </header>

      <div className={styles.layout}>
        <section className={styles.catalog} aria-label={t('prepare.catalogue')}>
          <div className={styles.equipGrid}>
            {content.catalog
              .filter((item) => !item.group && onSale(item, content))
              .map((item) => renderTile(item, false))}
          </div>
          {(['food', 'water'] as const).map((group) => (
            <div
              key={group}
              className={styles.tierRow}
              role="group"
              aria-label={t(group === 'food' ? 'prepare.foodSupplies' : 'prepare.waterSupplies')}
            >
              <span className={styles.tierLabel}>
                <Icon name={group} size={16} />
                {t(group === 'food' ? 'prepare.food' : 'prepare.water')}
              </span>
              {content.catalog
                .filter((item) => item.group === group && onSale(item, content))
                .map((item) => renderTile(item, true))}
            </div>
          ))}
        </section>

        <section className={styles.center}>
          <div className={styles.preview}>
            <ShelterView model={model} />
          </div>
          {detail && (
            <article className={styles.detail} aria-live="polite">
              <div className={styles.detailHead}>
                <Icon name={EQUIPMENT_ICON[detail.id]} size={22} className={styles.detailIcon} />
                <h2>{detail.name}</h2>
                <span className={styles.detailPrice}>{formatCredits(detail.price)}</span>
              </div>
              <p className={styles.detailDesc}>{detail.description}</p>
              <div className={styles.detailCols}>
                <ul className={styles.effects}>
                  {detail.effects.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
                <ul className={styles.limits}>
                  {detail.limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            </article>
          )}
        </section>

        <aside className={styles.sidebar}>
          <h2 className={styles.sideTitle}>{t('prepare.capacity')}</h2>
          <ul className={styles.stats}>
            {stats.map((s) => (
              <li key={s.label}>
                <Icon name={s.icon} size={16} />
                <span>{s.label}</span>
                <strong>{s.value}</strong>
              </li>
            ))}
          </ul>
          <p className={styles.note}>{t('prepare.included')}</p>

          <label className={styles.seed}>
            <span>{t('prepare.seed')}</span>
            <span className={styles.seedRow}>
              <input
                inputMode="numeric"
                value={seedText}
                onChange={(e) => setSeedText(e.target.value.replace(/[^0-9]/g, ''))}
                aria-invalid={!seedValid}
              />
              <button
                type="button"
                onClick={() => setSeedText(String(randomSeed()))}
                aria-label={t('prepare.newSeed')}
              >
                ↻
              </button>
            </span>
          </label>

          {game && game.status === 'running' && (
            <p className={styles.warning}>{t('prepare.replaces')}</p>
          )}

          {!confirming ? (
            <Button disabled={!summary.valid || !seedValid} onClick={() => setConfirming(true)}>
              {t('common.confirm')}
            </Button>
          ) : (
            <div
              className={styles.confirm}
              role="alertdialog"
              aria-label={t('prepare.confirmLabel')}
            >
              <p>
                {selection.length === 1
                  ? t('prepare.sealOne')
                  : t('prepare.sealMany', { count: selection.length })}
              </p>
              <div className={styles.confirmActions}>
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  {t('common.back')}
                </Button>
                <Button onClick={start}>{t('common.begin')}</Button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
