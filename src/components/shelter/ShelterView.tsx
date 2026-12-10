import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import sleeperImg from '@/assets/survivor/sleep.webp';
import standImg from '@/assets/survivor/stand.webp';
import walkImg from '@/assets/survivor/walk.webp';
import type { OccupantSpot } from './shelterViewModel';
import type { ItemStatus, ShelterViewModel } from './shelterViewModel';
import {
  box,
  facet,
  personTris,
  RESCUER,
  rnd,
  shade,
  SOLDIER,
  HELI,
  TRUCK,
  type Outfit,
  type Pose,
  type Tri,
} from './lowpoly';
import { Tris } from './Tris';
import styles from './ShelterView.module.css';

/**
 * Cross-section of the shelter in a low-poly style, driven entirely by a ShelterViewModel.
 * Original artwork: every object is built from flat, shaded triangles (see lowpoly.tsx).
 */

const C = {
  text: '#a3a6aa',
  accent: '#d98a2b',
  lamp: '#f4c46c',
  good: '#7f9a74',
  danger: '#c4553f',
  water: '#3d6a8a',
  waterLight: '#5d8aa8',
  wood: '#5a4632',
  woodDark: '#4a3a2a',
  steel: '#5b5f63',
  interior: '#1c1d1f',
};

const GROUND_Y = 110;
/** How much of the sky the compact view trims (it keeps the skyline and anything on the surface). */
const SKY_CROP = 34;
const FLOOR = 398;
const IN = { x: 50, y: 170, w: 860, h: FLOOR + 12 - 170 };
/** Size of the survivor inside the shelter, relative to the 205-unit model. */
const PERSON_SCALE = 0.64;

/* ------------------------------------------------------------ static geometry */

type Phase = 'day' | 'dusk' | 'night';
const SKY: Record<Phase, { top: string; bottom: string; ruins: string }> = {
  day: { top: '#5e584d', bottom: '#8c7f66', ruins: '#4a433a' },
  dusk: { top: '#2c2630', bottom: '#7a5240', ruins: '#2a2329' },
  night: { top: '#0e1117', bottom: '#272b36', ruins: '#171a20' },
};

function phaseOf(hour: number): Phase {
  if (hour >= 8 && hour <= 17) return 'day';
  if (hour >= 6 && hour <= 19) return 'dusk';
  return 'night';
}

const RUINS: [number, number, number][] = [
  [0, 50, 46],
  [60, 30, 60],
  [130, 34, 26],
  [240, 40, 54],
  [330, 26, 70],
  [430, 50, 34],
  [520, 36, 58],
  [600, 70, 24],
  [690, 44, 50],
  [790, 30, 64],
  [880, 52, 40],
  [935, 25, 30],
];

function ruinsTris(col: string): Tri[] {
  return RUINS.flatMap(([x, w, h], i) => {
    const peak = GROUND_Y - h - 10 * rnd(i);
    return [
      [
        `${x},${GROUND_Y} ${x},${GROUND_Y - h} ${x + w * 0.6},${peak} ${x + w},${GROUND_Y - h + 8} ${x + w},${GROUND_Y}`,
        col,
      ],
      [
        `${x + w * 0.6},${peak} ${x + w},${GROUND_Y - h + 8} ${x + w},${GROUND_Y} ${x + w * 0.5},${GROUND_Y}`,
        shade(col, 0.8),
      ],
    ] as Tri[];
  });
}
const RUINS_BY_PHASE: Record<Phase, Tri[]> = {
  day: ruinsTris(SKY.day.ruins),
  dusk: ruinsTris(SKY.dusk.ruins),
  night: ruinsTris(SKY.night.ruins),
};

const EARTH: Tri[] = (() => {
  const t: Tri[] = [];
  const cw = 40;
  const rh = 41;
  for (let r = 0; r < 8; r++) {
    for (let q = 0; q < 24; q++) {
      const x = q * cw;
      const y = 112 + r * rh;
      const base = r < 2 ? '#3b3127' : r < 5 ? '#30281f' : '#241e19';
      t.push(
        [`${x},${y} ${x + cw},${y} ${x},${y + rh}`, shade(base, 0.9 + rnd(r * 31 + q) * 0.22)],
        [
          `${x + cw},${y} ${x + cw},${y + rh} ${x},${y + rh}`,
          shade(base, 0.8 + rnd(r * 17 + q + 400) * 0.2),
        ],
      );
    }
  }
  t.push(['0,108 960,104 960,114 0,114', '#4a4034']);
  return t;
})();

const SHELL: Tri[] = [
  ...box(28, 150, 904, 282, '#55585b'),
  [
    `${IN.x},${IN.y} ${IN.x + IN.w},${IN.y} ${IN.x + IN.w},${IN.y + IN.h} ${IN.x},${IN.y + IN.h}`,
    C.interior,
  ],
  ...Array.from({ length: 18 }, (_, i): Tri => {
    const x = IN.x + i * 48;
    return [
      `${x},${IN.y} ${x + 48},${IN.y} ${x + 24},${300 + rnd(i) * 60}`,
      shade(C.interior, 1.12 + rnd(i + 3) * 0.12),
    ];
  }),
  [
    `${IN.x},${FLOOR} ${IN.x + IN.w},${FLOOR} ${IN.x + IN.w},${FLOOR + 12} ${IN.x},${FLOOR + 12}`,
    '#2c2d2e',
  ],
];

/** Pipes, partitions, ladder, bunk bed, desk and shelving: the parts that never change. */
const FURNITURE: Tri[] = [
  ...box(IN.x, 178, IN.w, 7, '#5a4a3a'),
  ...box(IN.x, 190, 420, 4, '#3c4a52'),
  ...[300, 540, 730].flatMap((x) => box(x, 196, 10, FLOOR - 196, '#3e4144')),
  // Ladder up the shaft.
  ...box(184, 112, 6, FLOOR - 112, '#7c8186'),
  ...box(208, 112, 6, FLOOR - 112, '#7c8186'),
  ...Array.from({ length: 14 }, (_, i) => box(184, 124 + i * 20, 30, 3, '#8c9196')).flat(),
  // Bunk bed.
  ...box(62, FLOOR - 44, 112, 10, C.wood),
  ...box(64, FLOOR - 34, 7, 34, C.woodDark),
  ...box(165, FLOOR - 34, 7, 34, C.woodDark),
  ...box(62, FLOOR - 104, 112, 8, C.wood),
  ...box(64, FLOOR - 96, 6, 52, C.woodDark),
  ...box(166, FLOOR - 96, 6, 52, C.woodDark),
  ...box(68, FLOOR - 112, 100, 8, '#6b5a44'),
  ...box(96, FLOOR - 52, 72, 8, '#5d6b57'),
  // Desk.
  ...box(222, FLOOR - 56, 76, 8, C.wood),
  ...box(226, FLOOR - 48, 6, 48, C.woodDark),
  ...box(288, FLOOR - 48, 6, 48, C.woodDark),
  // Store shelving.
  ...[FLOOR - 140, FLOOR - 96, FLOOR - 52].flatMap((y) => box(330, y, 196, 6, C.wood)),
  ...box(330, FLOOR - 146, 6, 146, C.woodDark),
  ...box(520, FLOOR - 146, 6, 146, C.woodDark),
  // Water racks.
  ...[FLOOR - 84, FLOOR - 42].flatMap((y) => box(562, y, 152, 4, '#4a4d50')),
];
const PILLOW = box(68, FLOOR - 52, 28, 8, '#e3ddd0');

const LAMPS = [110, 420, 690, 830];

const CRACKS = [
  'M120 172l10 22-6 14 12 18',
  'M470 172l-8 18 10 12',
  'M610 300l12 10-4 12 10 8',
  'M50 260l18 6 6 12',
  'M910 230l-16 8-4 14',
  'M760 172l6 16 10 4',
  'M380 220l10 12-6 12',
  'M860 410l-8-16 6-10',
];

const FOOD_COLORS = ['#7b8a5a', '#a14a3a', '#8a6a42'];
const FOOD_SLOTS = 24;
const WATER_SLOTS = 12;

/* -------------------------------------------------------------- vehicles */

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
  failX,
  failY,
}: {
  status: ItemStatus;
  preview: boolean;
  label: string;
  children: ReactNode;
  failX: number;
  failY: number;
}) {
  if (status === 'absent' && !preview) return null;
  const ghost = status === 'absent';
  return (
    <g className={ghost ? styles.ghost : undefined} opacity={ghost ? 1 : statusOpacity(status)}>
      <title>
        {label}
        {ghost
          ? ' (not installed)'
          : status === 'failed'
            ? ' — out of service'
            : status === 'worn'
              ? ' — worn'
              : ''}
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

function Label({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <text x={x} y={y} textAnchor="middle" className={styles.label}>
      {children}
    </text>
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

export function ShelterView({
  model,
  className,
  cropSky = false,
}: {
  model: ShelterViewModel;
  className?: string;
  /** Trim the top of the sky so the shelter fills a short screen. */
  cropSky?: boolean;
}) {
  const m = model;
  // Shake only for shocks that hit while the view is up, not for the last one of a loaded game.
  const [quietSeq] = useState(m.quakeSeq);
  const quake = m.quakeSeq !== quietSeq ? m.quakeSeq : 0;
  const preview = m.mode === 'preview';
  const it = m.items;
  const phase = phaseOf(m.hourOfDay);
  const sky = SKY[phase];
  const sunX = 60 + ((m.hourOfDay - 6) / 13) * 840;
  const crackCount = Math.min(CRACKS.length, Math.ceil(Math.max(0, 95 - m.structural) / 10));
  const cold = m.temperatureC < 15 ? Math.min(0.35, (15 - m.temperatureC) / 25) : 0;
  const warm = m.temperatureC > 25 ? Math.min(0.35, (m.temperatureC - 25) / 25) : 0;
  const haze = Math.max(0, (85 - m.airQuality) / 220);
  const hatchOpen = m.occupant.away || m.arrival !== 'none';
  const food = Math.ceil(m.levels.food * FOOD_SLOTS);
  const water = Math.ceil(m.levels.water * WATER_SLOTS);
  const battery = m.levels.battery;
  const batteryColor = battery > 0.4 ? C.good : battery > 0.15 ? C.accent : C.danger;
  return (
    <svg
      viewBox={cropSky ? `0 ${SKY_CROP} 960 ${440 - SKY_CROP}` : '0 0 960 440'}
      className={`${styles.view} ${className ?? ''}`}
      role="img"
      aria-label="Cross-section of the shelter"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="sv-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky.top} />
          <stop offset="1" stopColor={sky.bottom} />
        </linearGradient>
        <radialGradient id="sv-lantern">
          <stop offset="0" stopColor={C.lamp} stopOpacity="0.7" />
          <stop offset="0.4" stopColor={C.lamp} stopOpacity="0.25" />
          <stop offset="1" stopColor={C.lamp} stopOpacity="0" />
        </radialGradient>
        <clipPath id="sv-in">
          <rect x={IN.x} y={IN.y} width={IN.w} height={IN.h} />
        </clipPath>
      </defs>

      {/* Sky, ruined skyline and earth */}
      <rect width="960" height={GROUND_Y + 2} fill="url(#sv-sky)" />
      {phase === 'night' ? (
        <g fill="#8a8f96">
          <circle cx="780" cy="34" r="9" fill="#d8d4c8" opacity="0.8" />
          <circle cx="120" cy="30" r="1.2" />
          <circle cx="300" cy="52" r="1" />
          <circle cx="520" cy="24" r="1.2" />
          <circle cx="680" cy="60" r="1" />
        </g>
      ) : (
        <circle
          cx={sunX}
          cy={phase === 'day' ? 36 : 70}
          r="18"
          fill="#f0d49a"
          opacity={phase === 'day' ? 0.65 : 0.45}
        />
      )}
      {/* Everything on and under the ground shakes when a quake hits (keyed, so each new shock
          replays the animation). */}
      <g key={quake} className={quake > 0 ? styles.quake : undefined}>
        <Tris tris={RUINS_BY_PHASE[phase]} />
        <Tris tris={EARTH} />

        {m.raining && (
          <g className={styles.rain} stroke="#7d8b98" strokeWidth="1.5" opacity="0.7">
            <title>Raining</title>
            {Array.from({ length: 36 }, (_, i) => (
              <path key={i} d={`M${i * 27 + 8} ${(i * 37) % 70}l-6 14`} />
            ))}
          </g>
        )}

        {/* Surface hatch */}
        <g>
          <title>{hatchOpen ? 'Hatch open' : 'Hatch'}</title>
          <Tris tris={box(178, 100, 36, 8, '#55595d')} />
          <g transform={hatchOpen ? 'rotate(-60 176 100)' : undefined}>
            <Tris tris={box(174, 94, 44, 8, '#6b6f73')} />
          </g>
        </g>

        {/* Solar array */}
        <Item status={it.solarPanels} preview={preview} label="Solar panels" failX={890} failY={62}>
          {[700, 760, 820].map((x, i) => (
            <g key={x}>
              <Tris tris={box(x + 24, 94, 5, 14, '#3a3d40')} />
              <Tris
                tris={facet(
                  [
                    [x, 96],
                    [x + 16, 72],
                    [x + 56, 72],
                    [x + 40, 96],
                  ],
                  m.solarOutput > 0 && it.solarPanels === 'ok' ? '#2f4f74' : '#2b3138',
                  0.1,
                  300 + i * 7,
                )}
              />
            </g>
          ))}
          {!preview && (
            <path
              d={`M770 ${GROUND_Y}V${IN.y - 20}`}
              stroke="#55585b"
              strokeWidth="3"
              strokeDasharray="6 4"
            />
          )}
        </Item>

        {/* Rain collector on the surface */}
        <Item
          status={it.rainCollector}
          preview={preview}
          label="Rain collector"
          failX={604}
          failY={70}
        >
          <Tris tris={[...box(566, 94, 6, 14, '#4a565e'), ...box(590, 94, 6, 14, '#4a565e')]} />
          <Tris
            tris={facet(
              [
                [550, 80],
                [610, 80],
                [596, 96],
                [564, 96],
              ],
              '#5d6b74',
              0.1,
              330,
            )}
          />
        </Item>

        {/* Ventilation stack */}
        <Item
          status={it.ventilation}
          preview={preview}
          label="Ventilation system"
          failX={524}
          failY={70}
        >
          <Tris
            tris={[
              ...box(492, 66, 16, 104, '#4c5054'),
              ...facet(
                [
                  [484, 66],
                  [516, 66],
                  [510, 56],
                  [490, 56],
                ],
                '#6b6f73',
                0.1,
                340,
              ),
            ]}
          />
        </Item>

        {/* Visitors on the surface */}
        {m.rescueNearby && m.arrival === 'none' && (
          <g className={styles.heli}>
            <title>Rescue helicopter</title>
            <Tris tris={HELI} />
          </g>
        )}
        {m.arrival === 'army' && (
          <g>
            <title>Army rescue team at the hatch</title>
            <g transform={`translate(256 ${GROUND_Y - 2})`}>
              <Tris tris={TRUCK} />
            </g>
            <Figure outfit={SOLDIER} x={234} y={GROUND_Y - 2} scale={0.34} seed={11} />
            <Figure outfit={SOLDIER} x={150} y={GROUND_Y - 2} scale={0.34} seed={12} />
          </g>
        )}
        {m.arrival === 'helicopter' && (
          <g>
            <title>Rescue helicopter landed</title>
            <g transform={`translate(330 ${GROUND_Y - 18}) scale(1.3)`}>
              <Tris tris={HELI} />
            </g>
            <Figure outfit={RESCUER} x={250} y={GROUND_Y - 2} scale={0.34} seed={13} />
          </g>
        )}

        {/* Bunker */}
        <Tris tris={SHELL} />
        <g clipPath="url(#sv-in)">
          {cold > 0 && (
            <rect x={IN.x} y={IN.y} width={IN.w} height={IN.h} fill={C.water} opacity={cold} />
          )}
          {warm > 0 && (
            <rect x={IN.x} y={IN.y} width={IN.w} height={IN.h} fill="#c26a2a" opacity={warm} />
          )}

          {/* Feeds through the roof: solar cable, rain pipe, exhaust, air */}
          {it.rainCollector !== 'absent' && (
            <path d={`M580 ${IN.y}V214`} stroke={C.waterLight} strokeWidth="3" opacity="0.6" />
          )}

          <Tris tris={FURNITURE} />
          {!(m.occupant.asleep || !m.occupant.alive) && <Tris tris={PILLOW} />}

          {/* Lamps */}
          {LAMPS.map((x) => (
            <g key={x}>
              <title>
                {m.lightsOn ? 'Lights on' : m.powered ? 'Lights off' : 'No power for lights'}
              </title>
              <path d={`M${x} 185v14`} stroke="#6c7076" strokeWidth="2.5" />
              <Tris tris={box(x - 10, 199, 20, 10, m.lightsOn ? C.lamp : '#55575a')} />
              {m.lightsOn && (
                <polygon
                  points={`${x - 10},209 ${x + 10},209 ${x + 90},${FLOOR} ${x - 90},${FLOOR}`}
                  fill={C.lamp}
                  opacity="0.08"
                />
              )}
            </g>
          ))}

          {/* Crank lantern hung above the bunk, once found on a trip */}
          {m.lantern !== 'none' && (
            <g>
              <title>
                {m.lantern === 'lit'
                  ? 'Crank lantern: lit'
                  : m.lantern === 'dark'
                    ? 'Crank lantern: run down, crank it'
                    : 'Crank lantern: out'}
              </title>
              <path d="M150 185v13" stroke="#6c7076" strokeWidth="2" />
              <path d="M143 206q7 -12 14 0" fill="none" stroke="#8c9196" strokeWidth="2" />
              <Tris tris={box(141, 204, 18, 4, '#3e4144')} />
              <Tris tris={box(143, 208, 14, 17, m.lantern === 'lit' ? '#ffe2a0' : '#4f5256')} />
              <Tris tris={box(141, 225, 18, 5, '#3e4144')} />
            </g>
          )}

          {/* Radio on the desk */}
          <Item status={it.radio} preview={preview} label="Radio" failX={300} failY={FLOOR - 96}>
            <Tris tris={box(252, FLOOR - 82, 38, 26, C.steel)} />
            <Tris
              tris={box(
                257,
                FLOOR - 77,
                16,
                8,
                m.radio === 'live' ? '#c8d98a' : m.radio === 'on' ? '#5f7a4f' : '#2f3a2c',
              )}
            />
            <path d={`M286 ${FLOOR - 82}l12-24`} stroke="#8c9196" strokeWidth="2.5" />
            {m.radio === 'live' && (
              <path
                d={`M304 ${FLOOR - 108}l8 6-8 6M312 ${FLOOR - 114}l12 12-12 12`}
                stroke={C.accent}
                strokeWidth="2.5"
                fill="none"
                className={styles.blink}
              />
            )}
          </Item>

          {/* Medical cabinet on the wall */}
          <Item
            status={it.medicalSupplies}
            preview={preview}
            label="Medical supplies"
            failX={282}
            failY={222}
          >
            <Tris tris={box(234, 218, 46, 36, '#d8d4cc')} />
            <Tris tris={[...box(254, 224, 6, 24, C.danger), ...box(245, 233, 24, 6, C.danger)]} />
            <rect x="234" y="257" width={46 * m.levels.medical} height="4" fill={C.good} />
          </Item>

          {/* Stores */}
          <g>
            <title>Food stores</title>
            {Array.from({ length: food }, (_, i) => {
              const row = Math.floor(i / 8);
              const y = [FLOOR - 52, FLOOR - 96, FLOOR - 140][row] ?? FLOOR - 52;
              return (
                <Tris
                  key={i}
                  tris={box(
                    338 + (i % 8) * 23,
                    y - 20,
                    17,
                    20,
                    FOOD_COLORS[(i * 7) % 3] ?? '#7b8a5a',
                  )}
                />
              );
            })}
          </g>
          <Label x={428} y={232}>
            STORES
          </Label>
          <Item
            status={it.ventilation}
            preview={preview}
            label="Ventilation fan"
            failX={520}
            failY={212}
          >
            <g transform="translate(500 224)">
              <Tris
                tris={facet(
                  [
                    [-15, -9],
                    [0, -17],
                    [15, -9],
                    [15, 9],
                    [0, 17],
                    [-15, 9],
                  ],
                  '#3e4246',
                  0.1,
                  360,
                )}
              />
              <g className={m.ventilating ? styles.spin : undefined}>
                <path
                  d="M0 -2c-2-7 0-11 5-11 2 4-1 9-5 11zM2 2c7-1 10 3 8 8-5 1-8-3-8-8zM-2 2c-4 5-10 6-11 2 1-5 7-5 11-2z"
                  fill={C.text}
                />
              </g>
            </g>
          </Item>

          {/* Water */}
          <g>
            <title>Drinking water</title>
            {Array.from({ length: water }, (_, i) => {
              const x = 566 + (i % 4) * 36;
              const y = FLOOR - Math.floor(i / 4) * 42 - 36;
              return (
                <g key={i}>
                  <Tris
                    tris={facet(
                      [
                        [x, y + 4],
                        [x + 15, y],
                        [x + 30, y + 4],
                        [x + 30, y + 36],
                        [x, y + 36],
                      ],
                      C.water,
                      0.12,
                      500 + i * 5,
                    )}
                  />
                </g>
              );
            })}
          </g>
          <Item
            status={it.rainCollector}
            preview={preview}
            label="Rain tank"
            failX={652}
            failY={214}
          >
            <Tris
              tris={facet(
                [
                  [566, 216],
                  [640, 216],
                  [646, 230],
                  [640, 244],
                  [566, 244],
                  [560, 230],
                ],
                '#2c4152',
                0.1,
                380,
              )}
            />
            {m.raining && it.rainCollector === 'ok' && (
              <circle className={styles.drip} cx="604" cy="250" r="2.5" fill={C.waterLight} />
            )}
          </Item>
          <Label x={690} y={232}>
            WATER
          </Label>

          {/* Power room */}
          <g>
            <title>Base battery</title>
            <Tris tris={box(744, FLOOR - 96, 48, 96, '#3a3e42')} />
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <Tris tris={box(750, FLOOR - 88 + i * 30, 36, 22, '#4c5156')} />
                <rect
                  x="776"
                  y={FLOOR - 81 + i * 30}
                  width="5"
                  height="5"
                  fill={battery > (2 - i) / 3 ? C.good : C.danger}
                />
              </g>
            ))}
          </g>
          <Item
            status={it.batteryStorage}
            preview={preview}
            label="Battery storage"
            failX={822}
            failY={FLOOR - 104}
          >
            <Tris tris={box(798, FLOOR - 96, 48, 96, '#33383d')} />
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <Tris tris={box(804, FLOOR - 88 + i * 30, 36, 22, '#454b51')} />
                <rect
                  x="830"
                  y={FLOOR - 81 + i * 30}
                  width="5"
                  height="5"
                  fill={battery > (2 - i) / 3 ? C.good : C.danger}
                />
              </g>
            ))}
          </Item>
          <Item
            status={it.backupGenerator}
            preview={preview}
            label="Backup generator"
            failX={880}
            failY={FLOOR - 66}
          >
            <Tris
              tris={[
                ...box(852, FLOOR - 50, 52, 50, '#6b5a2c'),
                ...box(888, FLOOR - 64, 8, 14, '#3a3d40'),
              ]}
            />
            <circle
              cx="866"
              cy={FLOOR - 36}
              r="3.5"
              fill={m.generatorRunning ? C.accent : '#2a2e33'}
            />
            <path d={`M892 ${FLOOR - 64}V${IN.y}`} stroke="#55585b" strokeWidth="5" />
          </Item>
          <rect x="744" y="238" width="160" height="7" fill="#2a2e33" />
          <rect x="744" y="238" width={160 * battery} height="7" fill={batteryColor} />
          <Label x={824} y={230}>
            {`BATTERY ${Math.round(battery * 100)}%`}
          </Label>

          {!m.lightsOn && !preview && (
            <rect
              x={IN.x}
              y={IN.y}
              width={IN.w}
              height={IN.h}
              fill="#000"
              opacity={m.lantern === 'lit' ? 0.18 : 0.3}
              pointerEvents="none"
            />
          )}
          {m.lantern === 'lit' && (
            <circle
              cx="150"
              cy="216"
              r={m.lightsOn ? 80 : 170}
              fill="url(#sv-lantern)"
              pointerEvents="none"
            />
          )}

          {/* Damage and atmosphere */}
          {CRACKS.slice(0, crackCount).map((d) => (
            <path key={d} d={d} fill="none" stroke="#0b0c0d" strokeWidth="3" strokeLinejoin="round">
              <title>Structural damage</title>
            </path>
          ))}
          {m.humidity > 75 &&
            [100, 180, 420, 520, 640, 860].map((x) => (
              <circle key={x} cx={x} cy={IN.y + 10} r="2.2" fill={C.waterLight} opacity="0.7" />
            ))}
          {haze > 0 && (
            <rect
              x={IN.x}
              y={IN.y}
              width={IN.w}
              height={IN.h}
              fill="#8a8f96"
              opacity={haze}
              pointerEvents="none"
            />
          )}
        </g>

        <Occupant model={m} />
        {quake > 0 && (
          <g className={styles.dust} fill="#b9b2a4">
            <title>Aftershock</title>
            {Array.from({ length: 26 }, (_, i) => (
              <rect
                key={i}
                x={IN.x + 10 + rnd(i + 50) * (IN.w - 20)}
                y={IN.y + 4}
                width={2 + rnd(i + 80) * 4}
                height={2 + rnd(i + 90) * 4}
                style={{ animationDelay: `${(rnd(i + 70) * 0.6).toFixed(2)}s` }}
              />
            ))}
          </g>
        )}

        {/* Exhaust and smoke above ground */}
        {it.backupGenerator !== 'absent' && (
          <Tris tris={[...box(888, 70, 8, 80, '#4a4d50'), ...box(884, 66, 16, 6, '#5b5f63')]} />
        )}
        {m.generatorRunning && (
          <g fill="#6c7076" className={styles.smoke}>
            <circle cx="894" cy="52" r="8" />
            <circle cx="906" cy="38" r="10" />
          </g>
        )}
      </g>

      {preview && (
        <Label x={480} y={432}>
          FAINT ITEMS = AVAILABLE, NOT INSTALLED
        </Label>
      )}
    </svg>
  );
}

/* -------------------------------------------------------------- survivor */

/** Feet position of the standing survivor for each spot. */
const SPOTS: Record<OccupantSpot, { x: number; y: number }> = {
  bed: { x: 150, y: FLOOR },
  table: { x: 236, y: FLOOR },
  center: { x: 600, y: FLOOR },
  stores: { x: 300, y: FLOOR },
  water: { x: 660, y: FLOOR },
  power: { x: 712, y: FLOOR },
  // Foot of the access ladder: surface kit is serviced from the shaft, not outside.
  hatch: { x: 230, y: FLOOR },
};

/** Stool at the desk and a meal on it, while the survivor eats. */
const SEAT_X = 250;
const STOOL: Tri[] = [
  ...box(SEAT_X - 27, FLOOR - 46, 54, 6, C.wood),
  ...box(SEAT_X - 25, FLOOR - 40, 5, 40, C.woodDark),
  ...box(SEAT_X + 20, FLOOR - 40, 5, 40, C.woodDark),
  ...box(226, FLOOR - 68, 12, 12, '#a14a3a'),
  ...box(226, FLOOR - 70, 12, 3, '#c9ccd0'),
];

const HATCH_TOP = { x: 196, y: GROUND_Y - 2 };
const OFF_SCREEN = { x: -60, y: GROUND_Y - 2 };

/**
 * The survivor's sprites (cut out of a rendered walk cycle): a strip of WALK_FRAMES frames,
 * facing left, feet on the bottom edge; a still standing frame; and the sleeper on their side,
 * head to the left.
 */
const FIGURE_H = 232;
const FIGURE_W = Math.round((FIGURE_H * 157) / 320);
const WALK_FRAMES = 20;
const SLEEPER = { x: 62, y: FLOOR - 78, w: 120, h: Math.round((120 * 200) / 724) };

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

  const settled = !occ.away && arrived === target;
  const seated = settled && occ.eating;

  // The standing figure stays mounted while lying down, parked by the bed and hidden: on waking it
  // gets up and walks from there (a fresh element would slide in from the corner of the view).
  // Going out: up the ladder to the hatch, then off the left edge of the view (searching, so
  // out of sight). Coming back: in from the edge to the hatch, then down to the spot.
  const atHatch = occ.away !== (arrived === 'away');
  const outside = occ.away || atHatch;
  const spot = atHatch
    ? HATCH_TOP
    : occ.away
      ? OFF_SCREEN
      : lying
        ? SPOTS.bed
        : occ.eating
          ? { x: SEAT_X, y: FLOOR }
          : SPOTS[occ.spot];
  // Faces the way they last walked (the sprites face left).
  const [heading, setHeading] = useState({ x: spot.x, left: true });
  if (heading.x !== spot.x) setHeading({ x: spot.x, left: spot.x < heading.x });
  const scale = outside ? PERSON_SCALE * 0.55 : PERSON_SCALE;
  const walking = !settled && !lying;
  const marker =
    occ.alive && occ.condition !== 'good'
      ? occ.condition === 'critical'
        ? C.danger
        : C.accent
      : null;
  return (
    <>
      {lying && (
        <g>
          <title>{!occ.alive ? 'Deceased' : 'Sleeping'}</title>
          <image
            href={sleeperImg}
            x={SLEEPER.x}
            y={SLEEPER.y}
            width={SLEEPER.w}
            height={SLEEPER.h}
            className={occ.alive ? undefined : styles.deceased}
          />
          {occ.alive && (
            <text x="96" y={FLOOR - 92} className={styles.zzz}>
              z z
            </text>
          )}
        </g>
      )}
      {seated && (
        <g>
          <title>Eating</title>
          <Tris tris={STOOL} />
        </g>
      )}
      <g
        className={styles.person}
        visibility={lying ? 'hidden' : 'visible'}
        style={{ transform: `translate(${spot.x}px, ${spot.y}px) scale(${scale})` }}
      >
        <title>{outside ? 'Outside, searching for supplies' : seated ? 'Eating' : 'Awake'}</title>
        <g className={styles.body}>
          <g transform={heading.left ? undefined : 'scale(-1 1)'}>
            {walking ? (
              <svg
                x={-FIGURE_W / 2}
                y={-FIGURE_H}
                width={FIGURE_W}
                height={FIGURE_H}
                viewBox={`0 0 ${String(FIGURE_W)} ${String(FIGURE_H)}`}
              >
                <image
                  href={walkImg}
                  width={FIGURE_W * WALK_FRAMES}
                  height={FIGURE_H}
                  className={styles.walk}
                  style={{ '--walk-end': `${String(-FIGURE_W * WALK_FRAMES)}px` } as CSSProperties}
                />
              </svg>
            ) : (
              <image
                href={standImg}
                x={-FIGURE_W / 2}
                y={-FIGURE_H}
                width={FIGURE_W}
                height={FIGURE_H}
              />
            )}
          </g>
          {marker && (
            <polygon
              points={`0,${String(-FIGURE_H - 34)} 9,${String(-FIGURE_H - 22)} 0,${String(-FIGURE_H - 10)} -9,${String(-FIGURE_H - 22)}`}
              fill={marker}
            >
              <title>
                {occ.condition === 'critical' ? 'In critical condition' : 'In poor condition'}
              </title>
            </polygon>
          )}
        </g>
      </g>
    </>
  );
}
