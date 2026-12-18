import { t } from '@/i18n/i18n';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import baseImg from '@/assets/shelter/base.webp';
import batteryImg from '@/assets/shelter/battery.webp';
import hatch_openImg from '@/assets/shelter/hatch-open.webp';
import lanternImg from '@/assets/shelter/lantern.webp';
import lantern_offImg from '@/assets/shelter/lantern-off.webp';
import litImg from '@/assets/shelter/lit.webp';
import medicalImg from '@/assets/shelter/medical.webp';
import radioImg from '@/assets/shelter/radio.webp';
import rain_collectorImg from '@/assets/shelter/rain-collector.webp';
import rimImg from '@/assets/shelter/rim.webp';
import sky_dayImg from '@/assets/shelter/sky-day.webp';
import solar_panelsImg from '@/assets/shelter/solar-panels.webp';
import ventilationImg from '@/assets/shelter/ventilation.webp';
import wardrobe_openImg from '@/assets/shelter/wardrobe-open.webp';
import water_0Img from '@/assets/shelter/water-0.webp';
import water_1Img from '@/assets/shelter/water-1.webp';
import water_2Img from '@/assets/shelter/water-2.webp';
import water_3Img from '@/assets/shelter/water-3.webp';
import armyImg from '@/assets/surface/army.webp';
import helicopterImg from '@/assets/surface/helicopter.webp';
import sleeperFemaleImg from '@/assets/survivor/sleep-female.webp';
import sleeperImg from '@/assets/survivor/sleep.webp';
import repairFemaleImg from '@/assets/survivor/repair-female.webp';
import repairMaleImg from '@/assets/survivor/repair-male.webp';
import sitFemaleImg from '@/assets/survivor/sit-female.webp';
import sitMaleImg from '@/assets/survivor/sit-male.webp';
import standFemaleImg from '@/assets/survivor/stand-female.webp';
import standImg from '@/assets/survivor/stand.webp';
import walkFemaleImg from '@/assets/survivor/walk-female.webp';
import walkImg from '@/assets/survivor/walk.webp';
import type { OccupantSpot } from './shelterViewModel';
import type { ItemStatus, ShelterViewModel } from './shelterViewModel';
import type { Gender } from '@/types/simulation.types';
import { personTris, RESCUER, rnd, type Outfit, type Pose } from './lowpoly';
import { Tris } from './Tris';
import styles from './ShelterView.module.css';

/**
 * Cross-section of the shelter, driven entirely by a ShelterViewModel: a painted picture in
 * layers (src/assets/shelter, cut from the studio uploads), each placed where it sits in the
 * whole {W}×{H} picture and shown, faded or animated by the model. The visitors on the surface
 * are pictures too, except the rescuer at the hatch, still drawn in low poly (see lowpoly.ts).
 */

const W = 1376;
const H = 768;

const C = {
  accent: '#d98a2b',
  lamp: '#f4c46c',
  good: '#7f9a74',
  danger: '#c4553f',
  waterLight: '#5d8aa8',
  interior: '#1c1d1f',
};

/** Where the surface is (the survivor's feet up there) and where the floor is (feet inside). */
const GROUND_Y = 152;
const FLOOR = 652;
/** The room: walls, ceiling and floor of the shelter. */
const IN = { x: 100, y: 288, w: 1200, h: 366 };
/** How much of the sky the compact view trims (it keeps anything on the surface). */
const SKY_CROP = 60;
/** The colour along the bottom of the picture: the earth carries on in it below the picture. */
const EARTH_BOTTOM = '#1b1112';
/** How far up from the bottom the picture fades into that colour. */
const EARTH_FEATHER = 40;
/** The colour along the top of the sky picture: the sky carries on in it above the picture. */
const SKY_TOP = '#a0d4f4';
/** How far down the sky picture fades in from that colour. */
const SKY_FEATHER = 28;
/** Stars at night [x, y, r], spread over the sky and the bleed above it (fixed, not random). */
const STARS: [number, number, number][] = Array.from({ length: 70 }, (_, i) => [
  (i * 397 + 53) % 1376,
  ((i * 211 + 17) % 440) - 310,
  0.9 + (i % 3) * 0.45,
]);

/** Each layer, trimmed to its part, and where that part sits in the whole picture. */
const LAYER = {
  'sky-day': { src: sky_dayImg, x: 0, y: 0, w: 1376, h: 220 },
  rim: { src: rimImg, x: 100, y: 131, w: 956, h: 27 },
  base: { src: baseImg, x: 0, y: 133, w: 1376, h: 641 },
  lit: { src: litImg, x: 0, y: 134, w: 1376, h: 640 },
  'solar-panels': { src: solar_panelsImg, x: 885, y: 51, w: 372, h: 114 },
  'rain-collector': { src: rain_collectorImg, x: 322, y: 65, w: 269, h: 563 },
  ventilation: { src: ventilationImg, x: 786, y: 16, w: 266, h: 313 },
  battery: { src: batteryImg, x: 115, y: 553, w: 115, h: 105 },
  radio: { src: radioImg, x: 654, y: 452, w: 57, h: 90 },
  medical: { src: medicalImg, x: 1030, y: 507, w: 56, h: 50 },
  'water-0': { src: water_0Img, x: 365, y: 462, w: 171, h: 164 },
  'water-1': { src: water_1Img, x: 366, y: 462, w: 170, h: 164 },
  'water-2': { src: water_2Img, x: 366, y: 462, w: 174, h: 164 },
  'water-3': { src: water_3Img, x: 366, y: 453, w: 174, h: 174 },
  'hatch-open': { src: hatch_openImg, x: 142, y: 68, w: 166, h: 108 },
  lantern: { src: lanternImg, x: 511, y: 279, w: 80, h: 157 },
  'lantern-off': { src: lantern_offImg, x: 511, y: 280, w: 79, h: 156 },
  'wardrobe-open': { src: wardrobe_openImg, x: 845, y: 370, w: 165, h: 263 },
} as const;
type LayerId = keyof typeof LAYER;

function Layer({
  id,
  opacity,
  className,
}: {
  id: LayerId;
  opacity?: number | undefined;
  className?: string | undefined;
}) {
  const l = LAYER[id];
  return (
    <image
      href={l.src}
      x={l.x}
      y={l.y}
      width={l.w}
      height={l.h}
      opacity={opacity}
      className={className}
      preserveAspectRatio="none"
    />
  );
}

/** The army's picture (src/assets/surface/army.webp), cut from a painting of this whole picture. */
const ARMY = { x: 191, y: 27, w: 1010, h: 148 };

/** The old low-poly drawing's surface (960 wide, ground at 110) placed on this picture's ground. */
const LOWPOLY_SURFACE = `translate(0 ${String(GROUND_Y - 110 * (W / 960))}) scale(${String(W / 960)})`;

type Phase = 'day' | 'dusk' | 'night';

function phaseOf(hour: number): Phase {
  if (hour >= 8 && hour <= 17) return 'day';
  if (hour >= 6 && hour <= 19) return 'dusk';
  return 'night';
}

/** Cracks in the walls and ceiling, in room units (0–1), the more the structure is damaged. */
const CRACKS = [
  'M0.06 0l0.012 0.09-0.007 0.06 0.014 0.07',
  'M0.47 0l-0.009 0.07 0.012 0.05',
  'M0.65 0.5l0.014 0.04-0.005 0.05 0.012 0.03',
  'M0 0.36l0.02 0.03 0.007 0.05',
  'M1 0.24l-0.019 0.03-0.005 0.06',
  'M0.82 0l0.007 0.06 0.012 0.02',
  'M0.38 0.2l0.012 0.05-0.007 0.05',
  'M0.94 0.95l-0.009-0.07 0.007-0.04',
];

/** Fixed spots on the picture: failure marks of each item and the lantern hanging from the ceiling. */
const MARK = {
  solar: { x: 1240, y: 60 },
  rain: { x: 600, y: 80 },
  vent: { x: 880, y: 300 },
  battery: { x: 225, y: 553 },
  radio: { x: 716, y: 496 },
  medical: { x: 1086, y: 507 },
  lantern: { x: 540, y: 400 },
  ventGrill: { x: 846, y: 322 },
  filter: { x: 452, y: 446 },
  smoke: { x: 848, y: 12 },
};

/* -------------------------------------------------------------- pieces */

function statusOpacity(status: ItemStatus): number {
  return status === 'worn' ? 0.75 : status === 'failed' ? 0.55 : 1;
}

/** Wraps an item: hidden when absent (live), faint ghost when absent (preview). */
function Item({
  status,
  preview,
  label,
  children,
  mark,
}: {
  status: ItemStatus;
  preview: boolean;
  label: string;
  children: ReactNode;
  /** Where its failure or wear mark goes. */
  mark: { x: number; y: number };
}) {
  const failX = mark.x;
  const failY = mark.y;
  if (status === 'absent' && !preview) return null;
  const ghost = status === 'absent';
  return (
    <g className={ghost ? styles.ghost : undefined} opacity={ghost ? 1 : statusOpacity(status)}>
      <title>
        {ghost
          ? t('view.notInstalled', { label })
          : status === 'failed'
            ? t('view.outOfService', { label })
            : status === 'worn'
              ? t('view.worn', { label })
              : label}
      </title>
      {children}
      {status === 'failed' && !preview && (
        <g transform={`translate(${failX} ${failY - 12})`} fill="#5f6166" pointerEvents="none">
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              cx={(i - 1) * 5}
              r={6 + i * 2}
              className={styles.puff}
              style={{ animationDelay: `${i * 0.8}s` }}
            />
          ))}
        </g>
      )}
      {status === 'failed' && (
        <g transform={`translate(${failX} ${failY})`}>
          <circle r="11" fill={C.danger} />
          <path
            d="M-5 -5 5 5M5 -5 -5 5"
            stroke={C.interior}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
      )}
      {status === 'worn' && <circle cx={failX} cy={failY} r="5" fill={C.accent} />}
    </g>
  );
}

/** A low-poly figure standing at (x, y). */
function Figure({
  outfit,
  pose = 'stand',
  x,
  y,
  scale,
  seed,
}: {
  outfit: Outfit;
  pose?: Pose;
  x: number;
  y: number;
  scale: number;
  seed: number;
}) {
  const t = personTris(outfit, pose, seed);
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <Tris tris={[...t.legL, ...t.legR]} />
      <g transform={`translate(0 ${t.drop})`}>
        <Tris tris={t.body} />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------- view */

/** Things in the picture the player can click. */
export type HotspotId = 'hatch' | 'radio' | 'journal' | 'medical';

/** Where each hotspot's ring sits on the picture. */
const HOTSPOT: Record<HotspotId, { x: number; y: number }> = {
  hatch: { x: 232, y: 420 },
  radio: { x: 682, y: 512 },
  journal: { x: 586, y: 530 },
  medical: { x: 1058, y: 531 },
};

/** A small pulsing ring over something that can be clicked, named on hover or focus. */
function Hotspot({
  id,
  label,
  onPick,
}: {
  id: HotspotId;
  label: string;
  onPick: (id: HotspotId) => void;
}) {
  const { x, y } = HOTSPOT[id];
  const w = label.length * 13 + 28;
  return (
    <g
      className={styles.hotspot}
      role="button"
      tabIndex={0}
      aria-label={label}
      data-hotspot={id}
      onClick={() => {
        onPick(id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPick(id);
        }
      }}
    >
      <circle cx={x} cy={y} r="34" fill="transparent" />
      <circle cx={x} cy={y} r="30" className={styles.hotspotHalo} />
      <circle cx={x} cy={y} r="20" className={styles.hotspotRing} />
      <circle cx={x} cy={y} r="5" fill="#ffd28a" />
      <g className={styles.hotspotLabel} pointerEvents="none">
        <rect
          x={x - w / 2}
          y={y - 74}
          width={w}
          height="34"
          rx="17"
          fill="rgba(20,21,23,0.88)"
          stroke="#f0a540"
          strokeWidth="1.5"
        />
        <text x={x} y={y - 51} textAnchor="middle" className={styles.hotspotText}>
          {label}
        </text>
      </g>
    </g>
  );
}

export function ShelterView({
  model,
  className,
  cropSky = false,
  fill = false,
  hotspots,
  onHotspot,
}: {
  model: ShelterViewModel;
  className?: string | undefined;
  /** Trim the top of the sky so the shelter fills a short screen. */
  cropSky?: boolean;
  /** Cover the whole box, cutting what does not fit, instead of showing all of the picture. */
  fill?: boolean;
  /** Clickable things to ring, with their names. */
  hotspots?: { id: HotspotId; label: string }[];
  onHotspot?: (id: HotspotId) => void;
}) {
  const m = model;
  // Shake only for shocks that hit while the view is up, not for the last one of a loaded game.
  const [quietSeq] = useState(m.quakeSeq);
  const quake = m.quakeSeq !== quietSeq ? m.quakeSeq : 0;
  const preview = m.mode === 'preview';
  const it = m.items;
  const phase = phaseOf(m.hourOfDay);
  const nightOpacity = phase === 'night' ? 0.8 : phase === 'dusk' ? 0.4 : 0;
  // Pictures out on the surface darken with the sky.
  const dimmed: CSSProperties = {
    filter:
      phase === 'night' ? 'brightness(0.45)' : phase === 'dusk' ? 'brightness(0.75)' : undefined,
    transition: 'filter 0.8s',
  };
  const crackCount = Math.min(CRACKS.length, Math.ceil(Math.max(0, 95 - m.structural) / 10));
  const hatchOpen = m.occupant.away || m.arrival !== 'none';
  // In the preview the room is shown lit, to see what goes where.
  const lit = preview || m.lightsOn;
  const lanternLit = m.lantern === 'lit';
  // Barrels: the fullest picture there is for the water left (a third of the store each).
  const barrels = Math.ceil(m.levels.water * 3);
  const waterLayer = (['water-3', 'water-2', 'water-1', 'water-0'] as const).find(
    (id) => id in LAYER && Number(id.slice(-1)) <= barrels,
  ) as LayerId | undefined;
  const battery = m.levels.battery;
  // Kit painted in full light: dimmed with the room when the lights are off.
  const kit: CSSProperties = {
    filter: lit ? undefined : lanternLit ? 'brightness(0.72)' : 'brightness(0.58)',
    transition: 'filter 0.8s',
  };
  const roomScale = `translate(${String(IN.x)} ${String(IN.y)}) scale(${String(IN.w)} ${String(IN.h)})`;
  return (
    <svg
      viewBox={
        cropSky
          ? `0 ${String(SKY_CROP)} ${String(W)} ${String(H - SKY_CROP)}`
          : `0 0 ${String(W)} ${String(H)}`
      }
      className={`${styles.view} ${className ?? ''}`}
      role="img"
      aria-label={t('view.crossSection')}
      preserveAspectRatio={fill ? 'xMidYMid slice' : 'xMidYMid meet'}
    >
      <defs>
        <radialGradient id="sv-lantern">
          <stop offset="0" stopColor={C.lamp} stopOpacity="0.55" />
          <stop offset="0.35" stopColor={C.lamp} stopOpacity="0.2" />
          <stop offset="1" stopColor={C.lamp} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sv-sky-feather" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY_TOP} stopOpacity="1" />
          <stop offset="1" stopColor={SKY_TOP} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sv-earth-feather" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={EARTH_BOTTOM} stopOpacity="0" />
          <stop offset="1" stopColor={EARTH_BOTTOM} stopOpacity="1" />
        </linearGradient>
        <filter id="sv-soft" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <clipPath id="sv-in">
          <rect x={IN.x} y={IN.y} width={IN.w} height={IN.h} />
        </clipPath>
      </defs>

      {/* Bleed: when the panel is not the picture's shape, the picture carries on past its edges
          (meet keeps the whole picture in view; what lies outside the viewBox still shows inside
          the panel): plain sky above, which the sky picture fades into, and plain earth below, which
          the bottom of the picture fades into (no mirrored copies). */}
      <rect x={-W} y={-H} width={W * 3} height={H * 3} fill={EARTH_BOTTOM} />
      <rect x={-W} y={-H} width={W * 3} height={H + GROUND_Y} fill={SKY_TOP} />
      {/* Sky: the one picture, darkened at night and warmed at dusk, with stars at night */}
      <Layer id="sky-day" />
      <rect x={-W} y="0" width={W * 3} height={SKY_FEATHER} fill="url(#sv-sky-feather)" />
      <rect
        x={-W}
        y={-H}
        width={W * 3}
        height={H + GROUND_Y + 10}
        fill="#040a1c"
        opacity={nightOpacity}
        className={styles.fade}
      />
      <rect
        x={-W}
        y={-H}
        width={W * 3}
        height={H + GROUND_Y + 10}
        fill="#c26a2a"
        opacity={phase === 'dusk' ? 0.22 : 0}
        className={styles.fade}
      />
      <g fill="#e9eefc" opacity={phase === 'night' ? 0.85 : 0} className={styles.fade}>
        {STARS.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} />
        ))}
      </g>

      {/* Everything on and under the ground shakes when a quake hits (keyed, so each new shock
          replays the animation). */}
      <g key={quake} className={quake > 0 ? styles.quake : undefined}>
        {m.raining && (
          <g className={styles.rain} stroke="#9aa8b5" strokeWidth="2" opacity="0.6">
            <title>{t('view.raining')}</title>
            {Array.from({ length: 50 }, (_, i) => (
              <path key={i} d={`M${String(i * 28 + 8)} ${String((i * 37) % 110)}l-8 20`} />
            ))}
          </g>
        )}

        {/* Visitors on the surface (low poly, on the picture's ground) */}
        <g transform={LOWPOLY_SURFACE}>
          {m.rescueNearby && m.arrival === 'none' && (
            <g className={styles.heli}>
              <title>{t('view.helicopter')}</title>
              {/* Flies right to left (the picture faces right), drawn in view units. */}
              <g
                transform={`scale(${String(960 / W)}) translate(0 ${String(HELI_FLYING.drop)}) scale(-1 1)`}
                style={dimmed}
              >
                <Sprite strip={HELICOPTER} px={HELI_FLYING.width / HELICOPTER.fw} />
              </g>
            </g>
          )}
          {m.arrival === 'helicopter' && (
            <g>
              <title>{t('view.rescuerAtHatch')}</title>
              <Figure outfit={RESCUER} x={250} y={108} scale={0.34} seed={13} />
            </g>
          )}
        </g>

        <Layer id="rim" />
        {/* (The army's picture brings its own open hatch.) */}
        {hatchOpen && m.arrival !== 'army' && (
          <g>
            <title>{t('view.hatchOpen')}</title>
            <Layer id="hatch-open" />
          </g>
        )}

        {/* The shelter: dark, and lit over it while the lights are on */}
        <Layer id="base" />
        <Layer id="lit" opacity={lit ? 1 : 0} className={styles.fade} />
        <rect
          x={-W}
          y={H - EARTH_FEATHER}
          width={W * 3}
          height={EARTH_FEATHER}
          fill="url(#sv-earth-feather)"
        />

        <g style={kit}>
          <Item
            status={it.solarPanels}
            preview={preview}
            label={t('view.solarPanels')}
            mark={MARK.solar}
          >
            <Layer id="solar-panels" />
          </Item>
          <Item
            status={it.rainCollector}
            preview={preview}
            label={t('view.rainCollector')}
            mark={MARK.rain}
          >
            <Layer id="rain-collector" />
            {m.raining && it.rainCollector === 'ok' && (
              <circle
                className={styles.drip}
                cx={MARK.filter.x}
                cy={MARK.filter.y + 40}
                r="3"
                fill={C.waterLight}
              />
            )}
          </Item>
          <Item
            status={it.ventilation}
            preview={preview}
            label={t('view.ventilation')}
            mark={MARK.vent}
          >
            <Layer id="ventilation" />
            {m.ventilating && (
              <g className={styles.air} stroke="#c9d3da" strokeWidth="2" opacity="0.5" fill="none">
                <path d={`M${String(MARK.ventGrill.x - 14)} ${String(MARK.ventGrill.y + 8)}v18`} />
                <path d={`M${String(MARK.ventGrill.x)} ${String(MARK.ventGrill.y + 12)}v22`} />
                <path d={`M${String(MARK.ventGrill.x + 14)} ${String(MARK.ventGrill.y + 8)}v18`} />
              </g>
            )}
          </Item>
          <Item
            status={it.batteryStorage}
            preview={preview}
            label={t('view.batteryStorage')}
            mark={MARK.battery}
          >
            <Layer id="battery" />
          </Item>
          <g>
            <title>{t('view.batteryPct', { pct: Math.round(battery * 100) })}</title>
            <circle
              cx={MARK.battery.x - 12}
              cy={MARK.battery.y + 14}
              r="4"
              fill={battery > 0.4 ? C.good : battery > 0.15 ? C.accent : C.danger}
            />
          </g>
          <Item status={it.radio} preview={preview} label={t('view.radio')} mark={MARK.radio}>
            <Layer id="radio" />
            {m.radio !== 'off' && (
              <circle
                cx={LAYER.radio.x + 16}
                cy={LAYER.radio.y + 69}
                r="3"
                fill={m.radio === 'live' ? '#c8d98a' : '#5f7a4f'}
              />
            )}
            {m.radio === 'live' && (
              <path
                d={`M${String(MARK.radio.x)} ${String(MARK.radio.y - 10)}l8 6-8 6M${String(MARK.radio.x + 8)} ${String(MARK.radio.y - 16)}l12 12-12 12`}
                stroke={C.accent}
                strokeWidth="3"
                fill="none"
                className={styles.blink}
              />
            )}
          </Item>
          <Item
            status={it.medicalSupplies}
            preview={preview}
            label={t('view.medicalSupplies')}
            mark={MARK.medical}
          >
            <Layer id="medical" />
          </Item>
          {waterLayer && (
            <g>
              <title>{t('view.drinkingWater')}</title>
              <Layer id={waterLayer} />
            </g>
          )}
          {m.lantern !== 'none' && (
            <g>
              <title>
                {m.lantern === 'lit'
                  ? t('view.lanternLit')
                  : m.lantern === 'dark'
                    ? t('view.lanternDark')
                    : t('view.lanternOut')}
              </title>
              <Layer id={lanternLit ? 'lantern' : 'lantern-off'} />
              {lanternLit && (
                <ellipse
                  cx={MARK.lantern.x}
                  cy={MARK.lantern.y + 4}
                  rx="5"
                  ry="8"
                  fill="#ffd98a"
                  opacity="0.75"
                  className={styles.flicker}
                />
              )}
            </g>
          )}
        </g>

        {/* The army at the hatch (painted over this picture's surface: soldiers, the open door
            and their truck), in front of the surface kit, like the landed helicopter. */}
        {m.arrival === 'army' && (
          <g style={dimmed}>
            <title>{t('view.armyAtHatch')}</title>
            <image href={armyImg} x={ARMY.x} y={ARMY.y} width={ARMY.w} height={ARMY.h} />
          </g>
        )}

        {/* Landed: in front of the surface kit, nearer than it (there is no room beside it). */}
        {m.arrival === 'helicopter' && (
          <g
            transform={`translate(${String(HELI_LANDED.x)} ${String(HELI_LANDED.y)})`}
            style={dimmed}
          >
            <title>{t('view.helicopterLanded')}</title>
            <Sprite strip={HELICOPTER} px={HELI_LANDED.width / HELICOPTER.fw} />
          </g>
        )}

        {/* Cracks on the walls, behind the survivor. */}
        <g clipPath="url(#sv-in)" pointerEvents="none">
          {CRACKS.slice(0, crackCount).map((d) => (
            <path
              key={d}
              d={d}
              transform={roomScale}
              fill="none"
              stroke="#0b0c0d"
              strokeWidth="3.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
        {crackCount > 0 && <title>{t('view.structuralDamage')}</title>}

        {/* The survivor is under the room's light, like everything in it. */}
        <Occupant model={m} />

        <g clipPath="url(#sv-in)" pointerEvents="none">
          {!lit && !preview && (
            <rect
              x={IN.x}
              y={IN.y}
              width={IN.w}
              height={IN.h}
              fill="#000"
              opacity={lanternLit ? 0.05 : 0.22}
            />
          )}
          {lanternLit && (
            <circle
              cx={MARK.lantern.x}
              cy={MARK.lantern.y}
              r={lit ? 110 : 360}
              fill="url(#sv-lantern)"
              className={styles.flicker}
            />
          )}
          {m.humidity > 75 &&
            [0.05, 0.14, 0.38, 0.47, 0.6, 0.86].map((f) => (
              <circle
                key={f}
                cx={IN.x + f * IN.w}
                cy={IN.y + 42}
                r="3"
                fill={C.waterLight}
                opacity="0.7"
              />
            ))}
        </g>
        {quake > 0 && (
          <g className={styles.dust} fill="#b9b2a4">
            <title>{t('view.aftershock')}</title>
            {Array.from({ length: 30 }, (_, i) => (
              <rect
                key={i}
                x={IN.x + 10 + rnd(i + 50) * (IN.w - 20)}
                y={IN.y + 30}
                width={3 + rnd(i + 80) * 5}
                height={3 + rnd(i + 90) * 5}
                style={{ animationDelay: `${(rnd(i + 70) * 0.6).toFixed(2)}s` }}
              />
            ))}
          </g>
        )}

        {/* Exhaust from the stack while the generator runs */}
        {m.generatorRunning && (
          <g fill="#8a8e92" className={styles.smoke}>
            <title>{t('view.generatorRunning')}</title>
            <circle cx={MARK.smoke.x} cy={MARK.smoke.y} r="10" />
            <circle cx={MARK.smoke.x + 14} cy={MARK.smoke.y - 12} r="13" />
          </g>
        )}
      </g>

      {hotspots?.some((h) => h.id === 'journal') && (
        <g transform="rotate(-3 585 532)" pointerEvents="none" style={kit}>
          <rect x="560" y="526" width="52" height="11" rx="2" fill="#5a3a22" />
          <rect x="563" y="523" width="46" height="5" rx="1" fill="#e8dcc0" />
          <rect x="588" y="521" width="3" height="17" fill="#c0392b" />
        </g>
      )}
      {onHotspot &&
        hotspots?.map((h) => <Hotspot key={h.id} id={h.id} label={h.label} onPick={onHotspot} />)}

      {preview && (
        <text x={W / 2} y={H - 24} textAnchor="middle" className={styles.label}>
          FAINT ITEMS = AVAILABLE, NOT INSTALLED
        </text>
      )}
    </svg>
  );
}

/* -------------------------------------------------------------- survivor */

/** Feet position of the standing survivor for each spot. */
const SPOTS: Record<OccupantSpot, { x: number; y: number }> = {
  bed: { x: 1180, y: FLOOR },
  // Beside the table's right end (it spans about x 550–752), facing it: where the chair of the
  // sitting sprite stands, so sitting down to eat happens on the spot.
  table: { x: 784, y: FLOOR },
  center: { x: 1000, y: FLOOR },
  stores: { x: 800, y: FLOOR },
  water: { x: 452, y: FLOOR },
  power: { x: 872, y: FLOOR },
  // Foot of the access ladder: surface kit is serviced from the shaft, not outside.
  hatch: { x: 232, y: FLOOR },
};

const HATCH_TOP = { x: 226, y: GROUND_Y };
/** In front of the wardrobe, where the survivor gets dressed to go out. */
const WARDROBE = { x: 928, y: FLOOR };
const DRESS_MS = 1600;
const OFF_SCREEN = { x: -80, y: GROUND_Y };

/** One stretch of the way out or back in: where to, how long, and how. */
interface Leg {
  to: { x: number; y: number };
  ms: number;
  /** Up or down the ladder: a straight vertical move, no walking. */
  climb?: boolean;
  /** Up on the surface. */
  surface?: boolean;
  /** Walk cycle speed (hurrying). */
  pace?: number;
  /** Standing at the open wardrobe, getting dressed. */
  dress?: boolean;
}
const CLIMB_MS = 1300;
const SURFACE_MS = 1300;
/** Hurrying across the floor to or from the ladder: view units per second. */
const HURRY = 900;
const hurry = (from: { x: number }, to: { x: number }) =>
  Math.max(350, Math.round((Math.abs(to.x - from.x) / HURRY) * 1000));

function legsOut(from: { x: number; y: number }): Leg[] {
  return [
    { to: WARDROBE, ms: hurry(from, WARDROBE), pace: 1.6 },
    { to: WARDROBE, ms: DRESS_MS, dress: true },
    { to: SPOTS.hatch, ms: hurry(WARDROBE, SPOTS.hatch), pace: 1.6 },
    { to: HATCH_TOP, ms: CLIMB_MS, climb: true },
    { to: OFF_SCREEN, ms: SURFACE_MS, surface: true },
  ];
}

function legsIn(to: { x: number; y: number }): Leg[] {
  return [
    { to: HATCH_TOP, ms: SURFACE_MS, surface: true },
    { to: SPOTS.hatch, ms: CLIMB_MS, climb: true },
    { to, ms: hurry(SPOTS.hatch, to), pace: 1.6 },
  ];
}

/**
 * The survivor's sprites (cut out of a rendered walk cycle): a strip of WALK_FRAMES frames,
 * facing left, feet on the bottom edge; a still standing frame; and the sleeper on their side,
 * head to the left.
 */
const FIGURE_H = 205;
/** Size of the survivor inside the shelter (the sprites are drawn at FIGURE_H). */
const PERSON_SCALE = 1.235;

/**
 * A sprite strip (scripts/survivor-sprites.py): `frames` frames of fw×fh pixels side by side,
 * facing left, feet on the bottom edge; a standing figure's frame is 320 pixels high. `seconds`
 * per pass; `alternate` strips play forth and back (the clip does not loop by itself).
 */
interface Strip {
  href: string;
  fw: number;
  fh: number;
  frames: number;
  seconds: number;
  alternate?: boolean;
  /** Drawn at this many times the usual resolution (a standing figure 320 × hd pixels high). */
  hd?: number;
  /** Extra scale, for clips rendered closer than the walk cycle (the kneeling repair). */
  scale?: number;
}
/** The kneeling clip was rendered closer: its head is about a quarter bigger than when walking. */
const REPAIR_SCALE = 0.8;
type SpritePose = 'walk' | 'stand' | 'sit' | 'repair';
const SPRITES: Record<Gender, Record<SpritePose, Strip | null> & { walk: Strip; stand: Strip }> = {
  male: {
    walk: { href: walkImg, fw: 157, fh: 320, frames: 20, seconds: 1.6 },
    stand: { href: standImg, fw: 314, fh: 640, frames: 1, seconds: 0, hd: 2 },
    sit: { href: sitMaleImg, fw: 163, fh: 285, frames: 16, seconds: 3.1, alternate: true },
    repair: {
      href: repairMaleImg,
      fw: 169,
      fh: 262,
      frames: 20,
      seconds: 5,
      alternate: true,
      scale: REPAIR_SCALE,
    },
  },
  female: {
    walk: { href: walkFemaleImg, fw: 157, fh: 320, frames: 20, seconds: 1.3 },
    stand: { href: standFemaleImg, fw: 314, fh: 640, frames: 1, seconds: 0, hd: 2 },
    sit: { href: sitFemaleImg, fw: 163, fh: 285, frames: 16, seconds: 3.2, alternate: true },
    repair: {
      href: repairFemaleImg,
      fw: 169,
      fh: 262,
      frames: 20,
      seconds: 5,
      alternate: true,
      scale: REPAIR_SCALE,
    },
  },
};
/** The rescue helicopter, facing right, rotors turning (a strip like the survivor's). */
const HELICOPTER: Strip = { href: helicopterImg, fw: 360, fh: 133, frames: 12, seconds: 0.5 };
/** Landed on the ground between the rain collector and the stack, in front of them. */
const HELI_LANDED = { x: 690, y: GROUND_Y + 4, width: 290 };
/** Flying over the sky: its width, and how far below the flight line its skids hang. */
const HELI_FLYING = { width: 210, drop: 38 };

/** Sprite pixels to view units. */
const PX = FIGURE_H / 320;

/** One sprite strip, its feet at (0, 0), animated through its frames. */
function Sprite({
  strip,
  px: scale = PX,
  pace = 1,
}: {
  strip: Strip;
  px?: number;
  /** Plays the cycle this many times faster (hurrying to the ladder). */
  pace?: number | undefined;
}) {
  const px = (scale * (strip.scale ?? 1)) / (strip.hd ?? 1);
  const w = strip.fw * px;
  const h = strip.fh * px;
  if (strip.frames === 1) return <image href={strip.href} x={-w / 2} y={-h} width={w} height={h} />;
  // Looping: N jumps over N frames (the last one jumps back to the first). Back and forth: the
  // N frames at both ends included, N − 1 frame widths apart.
  const n = String(strip.frames);
  const style = {
    '--walk-end': `${String(-w * (strip.alternate ? strip.frames - 1 : strip.frames))}px`,
    animationDuration: `${String(strip.seconds / pace)}s`,
    animationTimingFunction: strip.alternate ? `steps(${n}, jump-none)` : `steps(${n})`,
    animationDirection: strip.alternate ? 'alternate' : 'normal',
  } as CSSProperties;
  return (
    <svg x={-w / 2} y={-h} width={w} height={h} viewBox={`0 0 ${String(w)} ${String(h)}`}>
      <image
        href={strip.href}
        width={w * strip.frames}
        height={h}
        className={styles.walk}
        style={style}
      />
    </svg>
  );
}
/** Asleep on the lower bunk, head to the left, resting on the same mattress line. */
const SLEEPER: Record<Gender, { href: string; x: number; y: number; w: number; h: number }> = {
  male: { href: sleeperImg, x: 1098, y: 500, w: 176, h: Math.round((176 * 200) / 724) },
  female: { href: sleeperFemaleImg, x: 1104, y: 494, w: 150, h: Math.round((150 * 200) / 546) },
};

/**
 * The survivor. They walk between spots (CSS transition, walk cycle) and stand still once there;
 * asleep or dead, they lie on the lower bunk; away, they cross the surface.
 */
function Occupant({ model }: { model: ShelterViewModel }) {
  const occ = model.occupant;
  const lying = occ.asleep || !occ.alive;
  const target = occ.away ? 'away' : occ.spot;
  const [arrived, setArrived] = useState(target);
  useEffect(() => {
    const id = setTimeout(() => setArrived(target), 1400);
    return () => clearTimeout(id);
  }, [target]);

  // The standing figure stays mounted while lying down, parked by the bed and hidden: on waking it
  // gets up and walks from there (a fresh element would slide in from the corner of the view).
  const home = lying ? SPOTS.bed : SPOTS[occ.spot];
  // Going out: to the wardrobe to get dressed, a brisk walk to the foot of the ladder, straight up
  // the shaft to the hatch, then off the left edge of the view (searching, so out of sight).
  // Coming back: the way out in reverse, without the wardrobe.
  const [trip, setTrip] = useState<{ away: boolean; legs: Leg[]; i: number }>({
    away: occ.away,
    legs: [],
    i: 0,
  });
  if (trip.away !== occ.away)
    setTrip({ away: occ.away, legs: occ.away ? legsOut(home) : legsIn(home), i: 0 });
  const leg = trip.legs[trip.i] as Leg | undefined;
  useEffect(() => {
    if (!leg) return;
    const id = setTimeout(() => setTrip((r) => ({ ...r, i: r.i + 1 })), leg.ms);
    return () => clearTimeout(id);
  }, [leg]);

  const settled = !occ.away && !leg && arrived === target;
  const seated = settled && occ.eating;
  const outside = occ.away || (leg !== undefined && leg.surface);
  const spot = leg ? leg.to : occ.away ? OFF_SCREEN : home;
  // Faces the way they last walked (the sprites face left).
  const [heading, setHeading] = useState({ x: spot.x, left: true });
  if (heading.x !== spot.x) setHeading({ x: spot.x, left: spot.x < heading.x });
  const walking =
    (!settled && !lying && !leg?.climb && !leg?.dress) ||
    (leg !== undefined && !leg.climb && !leg.dress);
  const set = SPRITES[occ.gender];
  const repairing = settled && occ.repairing;
  const sprite =
    (walking ? set.walk : seated ? set.sit : repairing ? set.repair : null) ??
    set.stand ??
    SPRITES.male.stand;
  const marker =
    occ.alive && occ.condition !== 'good'
      ? occ.condition === 'critical'
        ? C.danger
        : C.accent
      : null;
  // Painted in full light, like the kit: dimmed with the room.
  const dim = model.lightsOn
    ? undefined
    : model.lantern === 'lit'
      ? 'brightness(0.72)'
      : 'brightness(0.58)';
  return (
    <>
      {leg?.dress && (
        <g style={{ filter: dim }}>
          <Layer id="wardrobe-open" />
        </g>
      )}
      {lying && (
        <g>
          <title>{!occ.alive ? 'Deceased' : 'Sleeping'}</title>
          <image
            href={SLEEPER[occ.gender].href}
            x={SLEEPER[occ.gender].x}
            y={SLEEPER[occ.gender].y}
            width={SLEEPER[occ.gender].w}
            height={SLEEPER[occ.gender].h}
            className={occ.alive ? styles.figure : styles.deceased}
          />
          {occ.alive && (
            <text x="1130" y="490" className={styles.zzz}>
              z z
            </text>
          )}
        </g>
      )}
      <g
        className={styles.person}
        visibility={lying ? 'hidden' : 'visible'}
        style={{
          transform: `translate(${spot.x}px, ${spot.y}px) scale(${PERSON_SCALE})`,
          ...(leg
            ? {
                transitionDuration: `${String(leg.ms)}ms`,
                transitionTimingFunction: leg.climb ? 'linear' : 'ease-in-out',
              }
            : {}),
        }}
      >
        <title>
          {outside
            ? t('view.searching')
            : seated
              ? t('view.eating')
              : repairing
                ? t('view.repairing')
                : t('view.awake')}
        </title>
        {/* Contact shadow on the floor, so the figure stands in the room rather than on it. */}
        {!outside && (
          <ellipse
            cx="0"
            cy="-2"
            rx="34"
            ry="7"
            fill="#000"
            opacity="0.38"
            filter="url(#sv-soft)"
          />
        )}
        <g className={styles.body}>
          <g
            className={styles.figure}
            transform={heading.left || (seated && set.sit) ? undefined : 'scale(-1 1)'}
          >
            <Sprite strip={sprite} pace={leg?.pace} />
          </g>
          {marker && (
            <polygon
              points={`0,${String(-FIGURE_H - 34)} 9,${String(-FIGURE_H - 22)} 0,${String(-FIGURE_H - 10)} -9,${String(-FIGURE_H - 22)}`}
              fill={marker}
            >
              <title>{occ.condition === 'critical' ? t('view.critical') : t('view.poor')}</title>
            </polygon>
          )}
        </g>
      </g>
    </>
  );
}
