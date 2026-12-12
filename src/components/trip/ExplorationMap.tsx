import { useEffect, useRef, useState } from 'react';
import {
  defaultPlan,
  dropOnDay,
  inLockdown,
  knownDropIn,
  lateDeparture,
  lockdownDays,
  recentVisits,
  searchHours,
  sectorConfig,
  sectorRichness,
  sectors,
  sweepOnDay,
  unstable,
} from '@/engine';
import type { SectorId } from '@/types/config.types';
import type {
  DayWindow,
  SimulationContent,
  SimulationState,
  TripPlan,
} from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import { getLocale, t as translate } from '@/i18n/i18n';
import { useT } from '@/i18n/useT';
import mapImage from '@/assets/map/exploration-map.webp';
import { TripPlanner } from './TripPlanner';
import { sectorText } from './tripText';
import styles from './ExplorationMap.module.css';

/** The picture's own size: the areas and labels below are drawn in its pixels. */
const W = 1536;
const H = 1024;

interface Area {
  /** Outline of the sector on the picture. */
  points: string;
  /** The label box painted on the picture (covered by the translated one): x, y, w, h. */
  label: [number, number, number, number];
}

const AREAS: Record<SectorId, Area> = {
  residential: {
    points:
      '420,240 445,140 560,95 660,75 800,85 870,150 915,270 880,330 800,370 700,378 620,350 520,320',
    label: [614, 186, 204, 62],
  },
  commercial: {
    points:
      '805,385 830,345 1000,260 1160,220 1340,250 1385,330 1350,420 1200,530 1120,565 970,530 830,450',
    label: [1020, 318, 226, 67],
  },
  industrial: {
    points:
      '265,620 300,575 430,535 560,490 650,480 800,620 845,650 820,760 740,840 560,850 420,810 285,680',
    label: [435, 600, 219, 65],
  },
  medical: {
    points: '845,740 880,620 1000,575 1350,640 1400,700 1370,810 1250,910 1150,895 950,830',
    label: [1053, 658, 197, 68],
  },
};

const pct = (x: number, of: number) => `${String((x / of) * 100)}%`;

function box([x, y, w, h]: [number, number, number, number]) {
  return { left: pct(x, W), top: pct(y, H), minWidth: pct(w, W), minHeight: pct(h, H) };
}

const hoursLabel = (h: number) =>
  (Math.round(h * 10) / 10).toLocaleString(getLocale(), { maximumFractionDigits: 1 });

/** What the survivor knows before opening the hatch: the risks of going now, for this long. */
function tripWarning(game: SimulationState, content: SimulationContent, plan: TripPlan): string {
  const day = Math.floor(game.tick / 24);
  const known = (list: DayWindow[]) => list.some((w) => day >= w.fromDay && day <= w.toDay);
  const hints: string[] = [];
  if (sweepOnDay(game.seed, day, content) && known(game.radio.knownSweeps))
    hints.push(translate('radio.sweepToday'));
  if (dropOnDay(game.seed, day, content) && known(game.radio.knownDrops))
    hints.push(translate('radio.dropNearby'));
  const late = lateDeparture(game.tick, content, plan.hours)
    ? translate('radio.late', { hour: content.config.expedition.returnByHour })
    : null;
  const sealed = inLockdown(game.tick, content)
    ? translate('radio.sealed', { day: lockdownDays(content) + 1 })
    : null;
  return [
    ...(sealed ? [sealed] : []),
    ...(late ? [late] : []),
    translate('radio.fullHours', { hours: plan.hours }),
    ...hints,
    translate('radio.risks'),
  ].join(' ');
}

/** What the survivor knows of a sector right now (for its tags on the map). */
function sectorFacts(game: SimulationState, content: SimulationContent, id: SectorId) {
  const cfg = sectorConfig(content, id);
  const shaky = unstable(game, content);
  const danger =
    (((cfg?.outcomes.injured ?? 1) + (cfg?.outcomes.killed ?? 1)) / 2) *
    (shaky ? (cfg?.aftershockDanger ?? 1) : 1);
  const visits = recentVisits(game, content, id);
  const richness = sectorRichness(game, content, id);
  return {
    travel: cfg?.travelHours ?? 0,
    unstable: shaky,
    drop: knownDropIn(game, content, id),
    danger: danger < 1 ? 'map.dangerLow' : danger < 1.25 ? 'map.dangerMedium' : 'map.dangerHigh',
    tone: danger < 1 ? 'good' : danger < 1.25 ? 'warn' : 'danger',
    searched: visits === 0 ? 'map.untouched' : richness >= 0.85 ? 'map.searched' : 'map.pickedOver',
  };
}

/**
 * Before a trip the player chose: the map of the town around the shelter. Pick a sector, how long
 * and what for, then open the hatch; the engine plays the trip out. Time stands still meanwhile.
 */
export function ExplorationMap({
  game,
  content,
  onClose,
}: {
  game: SimulationState;
  content: SimulationContent;
  onClose: () => void;
}) {
  const store = useGameStore();
  const t = useT();
  const [plan, setPlan] = useState<TripPlan>(() => defaultPlan(content));
  const [hover, setHover] = useState<SectorId | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const ids = sectors(content);
  const sector = plan.sector ?? null;

  useEffect(() => {
    store.holdForMap();
    return () => store.releaseMap();
  }, [store]);

  useEffect(() => {
    cardRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choose = (id: SectorId) => setPlan((p) => ({ ...p, sector: id }));
  const late = lateDeparture(game.tick, content, plan.hours);
  const facts = sector ? sectorFacts(game, content, sector) : null;
  const text = sector ? sectorText(sector) : null;

  return (
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        ref={cardRef}
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <h2 id="map-title">
            <Icon name="hatch" size={16} /> {t('map.title')}
          </h2>
          <span className={styles.day}>
            {t('common.day', { day: Math.floor(game.tick / 24) + 1 })}
          </span>
          <button
            type="button"
            className={styles.close}
            aria-label={t('map.close')}
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.mapCell}>
            <div className={styles.map}>
              <img src={mapImage} alt="" className={styles.image} draggable={false} />
              <svg
                className={styles.areas}
                viewBox={`0 0 ${String(W)} ${String(H)}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {ids.map((id) => (
                  <polygon
                    key={id}
                    points={AREAS[id].points}
                    className={styles.area}
                    data-sector={id}
                    data-selected={sector === id ? 'yes' : undefined}
                    data-hover={hover === id ? 'yes' : undefined}
                    onClick={() => choose(id)}
                    onMouseEnter={() => setHover(id)}
                    onMouseLeave={() => setHover(null)}
                  />
                ))}
              </svg>

              {/* The picture's English captions, covered by translated ones. */}
              <div className={styles.titleBox} style={box([22, 17, 480, 88])}>
                <strong>{t('map.title')}</strong>
                <span>{t('map.hint')}</span>
              </div>
              <div className={styles.shelterBox} style={box([150, 322, 112, 46])}>
                {t('map.shelter')}
              </div>
              <div className={styles.infoBox} style={box([20, 906, 483, 84])}>
                {t('map.info')}
              </div>

              <div className={styles.labels} role="radiogroup" aria-label={t('map.hint')}>
                {ids.map((id) => {
                  const f = sectorFacts(game, content, id);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={sector === id}
                      className={styles.label}
                      data-sector={id}
                      style={box(AREAS[id].label)}
                      onClick={() => choose(id)}
                      onMouseEnter={() => setHover(id)}
                      onMouseLeave={() => setHover(null)}
                    >
                      <strong>{sectorText(id).name}</strong>
                      <span>{sectorText(id).sub}</span>
                      {(f.drop || f.unstable) && (
                        <em data-tone={f.drop ? 'good' : 'danger'}>
                          {f.drop ? t('map.drop') : t('map.unstable')}
                        </em>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className={styles.side}>
            {sector && facts && text ? (
              <section className={styles.sector} data-sector={sector} aria-live="polite">
                <h3>{text.name}</h3>
                <p className={styles.sub}>{text.sub}</p>
                <div className={styles.tags}>
                  <span className={styles.tag} data-tone={facts.tone}>
                    {t(facts.danger)}
                  </span>
                  <span
                    className={styles.tag}
                    data-tone={facts.searched === 'map.pickedOver' ? 'warn' : undefined}
                  >
                    {t(facts.searched)}
                  </span>
                  {facts.unstable && (
                    <span className={styles.tag} data-tone="danger">
                      {t('map.unstable')}
                    </span>
                  )}
                  {facts.drop && (
                    <span className={styles.tag} data-tone="good">
                      {t('map.drop')}
                    </span>
                  )}
                </div>
                <p className={styles.text}>{text.text}</p>
                <p className={styles.time}>
                  {t('map.time', {
                    travel: hoursLabel(facts.travel),
                    search: hoursLabel(searchHours(content, sector, plan.hours)),
                  })}
                </p>
              </section>
            ) : (
              <p className={styles.pick}>{t('map.pick')}</p>
            )}

            <TripPlanner game={game} content={content} plan={plan} onChange={setPlan} />

            <p className={styles.warning}>{tripWarning(game, content, plan)}</p>

            <div className={styles.actions}>
              <Button variant="ghost" onClick={onClose}>
                {t('radio.stayInside')}
              </Button>
              <Button
                disabled={ids.length > 0 && !sector}
                onClick={() => {
                  store.goOutside(plan);
                  onClose();
                }}
              >
                {late ? t('radio.goAnyway') : t('radio.goFor', { hours: plan.hours })}
              </Button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
