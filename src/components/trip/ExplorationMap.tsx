import { useEffect, useRef, useState } from 'react';
import {
  defaultPlan,
  inLockdown,
  knownDropIn,
  lateDeparture,
  lockdownDays,
  recentVisits,
  sectorConfig,
  sectorRichness,
  searchedSpots,
  sectors,
  unstable,
} from '@/engine';
import type { SectorId } from '@/types/config.types';
import type { SimulationContent, SimulationState, TripPlan } from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import { t as translate } from '@/i18n/i18n';
import { useT } from '@/i18n/useT';
import { TripPlanner } from './TripPlanner';
import { StoryDialog } from '@/components/story/StoryDialog';
import { sectorText } from './tripText';
import { mapPack, type MapPack } from './mapPacks';
import { spotLabel, type SectorView, type Spot, type SpotKind } from './sectorSpots';
import styles from './ExplorationMap.module.css';

const pct = (x: number, of: number) => `${String((x / of) * 100)}%`;

function box([x, y, w, h]: [number, number, number, number], width: number, height: number) {
  return {
    left: pct(x, width),
    top: pct(y, height),
    minWidth: pct(w, width),
    minHeight: pct(h, height),
  };
}

/** Where a sector sits on the town map (the middle of its outline): the zoom heads there. */
function centre(map: MapPack, id: SectorId) {
  const xy = map.areas[id].points
    .split(' ')
    .map((p) => p.split(',').map(Number) as [number, number]);
  const x = xy.reduce((sum, p) => sum + p[0], 0) / xy.length;
  const y = xy.reduce((sum, p) => sum + p[1], 0) / xy.length;
  return `${pct(x, map.width)} ${pct(y, map.height)}`;
}

/** How long the zoom into a sector takes (the close-up then comes in). */
const ZOOM_MS = 480;

const spotName = (kind: SpotKind) =>
  translate(`map.spot${kind.charAt(0).toUpperCase()}${kind.slice(1)}`);

/** A plain tip before opening the hatch (the lockdown is said by the general, on Go). */
function tripAdvice(): string[] {
  return [translate('trip.adviceDaylight')];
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
  const map = mapPack(content.scenario.id);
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

  /** The sector seen up close (its buildings), and the one being zoomed into. */
  const [closeUp, setCloseUp] = useState<SectorId | null>(null);
  const [zooming, setZooming] = useState<SectorId | null>(null);
  useEffect(() => {
    if (!zooming) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = setTimeout(
      () => {
        setCloseUp(zooming);
        setZooming(null);
      },
      still ? 0 : ZOOM_MS,
    );
    return () => clearTimeout(id);
  }, [zooming]);

  const choose = (id: SectorId) => {
    // Another sector: the building picked in the last one no longer applies.
    setPlan((p) => (p.sector === id ? p : { hours: p.hours, objective: p.objective, sector: id }));
    if (map.sectors[id]) setZooming(id);
  };
  const view = closeUp ? map.sectors[closeUp] : null;
  const pickedSpot = view?.spots.find((x) => x.id === plan.spot) ?? null;
  const searched = sector ? searchedSpots(game, sector) : [];
  const late = lateDeparture(game.tick, content, plan.hours);
  // Going out during the lockdown: the general forbids it first; the player may go anyway.
  const [forbidden, setForbidden] = useState(false);
  const go = () => {
    store.goOutside(plan);
    onClose();
  };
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
            {closeUp && view ? (
              <CloseUp
                key={closeUp}
                id={closeUp}
                view={view}
                picked={plan.spot ?? null}
                searched={searched}
                onPick={(spot) => setPlan((p) => ({ ...p, spot }))}
                onBack={() => setCloseUp(null)}
              />
            ) : (
              <div
                className={styles.map}
                data-zooming={zooming ? 'yes' : undefined}
                style={zooming ? { transformOrigin: centre(map, zooming) } : undefined}
              >
                <img src={map.image} alt="" className={styles.image} draggable={false} />
                <svg
                  className={styles.areas}
                  viewBox={`0 0 ${String(map.width)} ${String(map.height)}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {ids.map((id) => (
                    <polygon
                      key={id}
                      points={map.areas[id].points}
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
                <div
                  className={styles.titleBox}
                  style={box(map.captions.title, map.width, map.height)}
                >
                  <strong>{t('map.title')}</strong>
                  <span>{t('map.hint')}</span>
                </div>
                <div
                  className={styles.shelterBox}
                  style={box(map.captions.shelter, map.width, map.height)}
                >
                  {t('map.shelter')}
                </div>
                <div
                  className={styles.infoBox}
                  style={box(map.captions.info, map.width, map.height)}
                >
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
                        style={box(map.areas[id].label, map.width, map.height)}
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
            )}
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
                {view && closeUp === sector && (
                  <p className={styles.building} data-picked={pickedSpot ? 'yes' : undefined}>
                    {pickedSpot
                      ? t('map.building', { name: spotLabel(view, pickedSpot, spotName) })
                      : t('map.pickBuilding')}
                    {pickedSpot && searched.includes(pickedSpot.id) && (
                      <span> {t('map.searchedBefore')}</span>
                    )}
                  </p>
                )}
              </section>
            ) : (
              <p className={styles.pick}>{t('map.pick')}</p>
            )}

            <TripPlanner game={game} content={content} plan={plan} onChange={setPlan} />

            <ul className={styles.warning}>
              {tripAdvice().map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>

            <div className={styles.actions}>
              <Button variant="ghost" onClick={onClose}>
                {t('radio.stayInside')}
              </Button>
              <Button
                disabled={
                  (ids.length > 0 && !sector) ||
                  (sector !== null && !!map.sectors[sector] && !plan.spot)
                }
                onClick={() => {
                  if (inLockdown(game.tick, content)) setForbidden(true);
                  else go();
                }}
              >
                {late ? t('radio.goAnyway') : t('radio.goFor', { hours: plan.hours })}
              </Button>
            </div>
          </aside>
        </div>
      </div>
      {forbidden && (
        <div className={styles.overMap}>
          <StoryDialog
            speaker="general"
            title={t('trip.lockdownTitle')}
            text={t('trip.lockdownText', { day: lockdownDays(content) + 1 })}
            tone="bad"
            actions={
              <>
                <Button variant="ghost" onClick={go}>
                  {t('radio.goAnyway')}
                </Button>
                <Button data-autofocus onClick={onClose}>
                  {t('radio.stayInside')}
                </Button>
              </>
            }
          />
        </div>
      )}
    </div>
  );
}

/**
 * A sector up close: its picture and the buildings and plots the survivor can head for. Those
 * already searched carry a grey cross (they can be picked again; nothing differs between them).
 */
function CloseUp({
  id,
  view,
  picked,
  searched,
  onPick,
  onBack,
}: {
  id: SectorId;
  view: SectorView;
  picked: string | null;
  searched: readonly string[];
  onPick: (spot: string) => void;
  onBack: () => void;
}) {
  const t = useT();
  const [hover, setHover] = useState<Spot | null>(null);
  const shown = hover ?? view.spots.find((x) => x.id === picked) ?? null;
  return (
    <div
      className={`${styles.map} ${styles.closeUp}`}
      style={{
        aspectRatio: `${String(view.w)} / ${String(view.h)}`,
        width: `min(100cqw, ${String((view.w / view.h) * 100)}cqh)`,
      }}
    >
      <img src={view.image} alt="" className={styles.image} draggable={false} />
      <div className={styles.titleBox} style={box(view.title, view.w, view.h)}>
        <strong>{sectorText(id).name}</strong>
        <span>{t('map.pickBuilding')}</span>
      </div>
      {view.label && (
        <div className={styles.sectorTag} style={box(view.label, view.w, view.h)}>
          <strong>{sectorText(id).name}</strong>
          <span>{sectorText(id).sub}</span>
        </div>
      )}
      <div className={styles.spots} role="radiogroup" aria-label={t('map.pickBuilding')}>
        {view.spots.map((s) => {
          const name = spotLabel(view, s, spotName);
          const done = searched.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={picked === s.id}
              aria-label={done ? `${name} · ${t('map.spotSearched')}` : name}
              title={name}
              className={styles.spot}
              data-searched={done ? 'yes' : undefined}
              style={{ left: pct(s.x, view.w), top: pct(s.y, view.h) }}
              onClick={() => onPick(s.id)}
              onMouseEnter={() => setHover(s)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s)}
              onBlur={() => setHover(null)}
            >
              {done && (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              )}
            </button>
          );
        })}
      </div>
      {shown && (
        <div
          className={styles.spotName}
          style={{ left: pct(shown.x, view.w), top: pct(shown.y, view.h) }}
          aria-hidden="true"
        >
          {spotLabel(view, shown, spotName)}
          {searched.includes(shown.id) && <em>{t('map.spotSearched')}</em>}
        </div>
      )}
      <button type="button" className={styles.backToTown} onClick={onBack}>
        ← {t('map.back')}
      </button>
    </div>
  );
}
