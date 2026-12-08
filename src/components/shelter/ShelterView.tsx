import type { ReactNode } from 'react';
import type { OccupantSpot } from './shelterViewModel';
import type { ItemStatus, ShelterViewModel } from './shelterViewModel';
import styles from './ShelterView.module.css';

/**
 * Cross-section illustration of the shelter, driven entirely by a ShelterViewModel.
 * Original artwork drawn with SVG primitives.
 */

const C = {
  wall: '#3a3f46',
  wallDark: '#2a2e33',
  interior: '#16181b',
  ground: '#191816',
  strata: '#24221f',
  text: '#a3a6aa',
  faint: '#6c7076',
  light: '#e4e1da',
  accent: '#d98a2b',
  accentMuted: '#a8712f',
  good: '#7f9a74',
  danger: '#c4553f',
  water: '#3d6a8a',
  waterLight: '#5d8aa8',
};

const GROUND_Y = 110;
const BUNKER = { x: 40, y: 160, w: 880, h: 250 };
const FLOOR_Y = BUNKER.y + BUNKER.h - 12;

function statusOpacity(status: ItemStatus): number {
  return status === 'worn' ? 0.75 : status === 'failed' ? 0.55 : 1;
}

/** Wraps an item: hidden when absent (live), dashed ghost when absent (preview). */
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

function Label({
  x,
  y,
  children,
  anchor = 'middle',
}: {
  x: number;
  y: number;
  children: ReactNode;
  anchor?: 'start' | 'middle' | 'end';
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} className={styles.label}>
      {children}
    </text>
  );
}

const CRACKS = [
  'M120 160l8 18-6 10 10 16',
  'M300 160l-6 14 8 8-4 14',
  'M560 300l12 10-4 12 10 8',
  'M40 260l18 6 6 12',
  'M920 230l-16 8-4 14',
  'M700 160l6 16 10 4',
  'M380 220l10 12-6 12',
  'M820 410l-8-16 6-10',
];

function skyColor(hour: number): string {
  if (hour >= 8 && hour <= 17) return '#262a2f';
  if (hour >= 6 && hour <= 19) return '#1f2226';
  return '#111316';
}

export function ShelterView({ model, className }: { model: ShelterViewModel; className?: string }) {
  const m = model;
  const preview = m.mode === 'preview';
  const it = m.items;
  const day = m.hourOfDay >= 7 && m.hourOfDay <= 18;
  const sunX = 60 + ((m.hourOfDay - 6) / 13) * 840;
  const crackCount = Math.min(CRACKS.length, Math.ceil(Math.max(0, 95 - m.structural) / 10));
  const cold = m.temperatureC < 15 ? Math.min(0.35, (15 - m.temperatureC) / 25) : 0;
  const warm = m.temperatureC > 25 ? Math.min(0.35, (m.temperatureC - 25) / 25) : 0;
  const haze = Math.max(0, (85 - m.airQuality) / 220);
  return (
    <svg
      viewBox="0 0 960 440"
      className={`${styles.view} ${className ?? ''}`}
      role="img"
      aria-label="Cross-section of the shelter"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <pattern id="strata" width="60" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 18h26M34 6h20" stroke={C.strata} strokeWidth="2" />
        </pattern>
        <radialGradient id="lamp" cx="0.5" cy="0" r="0.8">
          <stop offset="0" stopColor={C.accent} stopOpacity="0.28" />
          <stop offset="1" stopColor={C.accent} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Sky and surface */}
      <rect width="960" height={GROUND_Y} fill={skyColor(m.hourOfDay)} />
      {day ? (
        <circle cx={sunX} cy={46} r="14" fill={C.accent} opacity="0.85" />
      ) : (
        <g fill={C.faint}>
          <circle cx="780" cy="38" r="10" fill="#8a8f96" />
          <circle cx="120" cy="30" r="1.2" />
          <circle cx="300" cy="52" r="1" />
          <circle cx="520" cy="24" r="1.2" />
          <circle cx="680" cy="70" r="1" />
        </g>
      )}
      <rect y={GROUND_Y} width="960" height={440 - GROUND_Y} fill={C.ground} />
      <rect y={GROUND_Y} width="960" height={440 - GROUND_Y} fill="url(#strata)" />
      <path d={`M0 ${GROUND_Y}h960`} stroke={C.wall} strokeWidth="3" />
      {m.rescueNearby && (
        <g className={styles.heli} fill="#8a8f96">
          <title>Rescue helicopter</title>
          <ellipse cx="0" cy="0" rx="22" ry="9" />
          <path d="M18 -2h30v4h-30z" />
          <path d="M-30 -14h60" stroke="#8a8f96" strokeWidth="2.5" />
          <path d="M0 -9v-5M-12 9l-4 6h32l-4-6" stroke="#8a8f96" strokeWidth="2" fill="none" />
        </g>
      )}
      {m.raining && (
        <g className={styles.rain} stroke="#5d6b78" strokeWidth="1.5">
          <title>Raining</title>
          {Array.from({ length: 36 }, (_, i) => (
            <path key={i} d={`M${i * 27 + 8} ${(i * 37) % 70}l-6 14`} />
          ))}
        </g>
      )}

      {/* Surface hatch and access shaft */}
      <rect
        x="96"
        y="90"
        width="56"
        height="20"
        rx="3"
        fill={C.wallDark}
        stroke={C.wall}
        strokeWidth="2"
        transform={m.occupant.away ? 'rotate(-55 96 110)' : undefined}
      >
        <title>{m.occupant.away ? 'Hatch open' : 'Hatch'}</title>
      </rect>
      <rect
        x="112"
        y={GROUND_Y}
        width="24"
        height={BUNKER.y - GROUND_Y}
        fill={C.interior}
        stroke={C.wall}
        strokeWidth="2"
      />
      {[124, 136, 148].map((y) => (
        <path key={y} d={`M114 ${y}h20`} stroke={C.faint} strokeWidth="2" />
      ))}

      {/* Solar array */}
      <Item status={it.solarPanels} preview={preview} label="Solar panels" failX={850} failY={60}>
        {[620, 700, 780].map((x) => (
          <g key={x}>
            <path
              d={`M${x + 30} ${GROUND_Y}v-22M${x + 10} ${GROUND_Y}v-10`}
              stroke={C.faint}
              strokeWidth="3"
            />
            <path
              d={`M${x} ${GROUND_Y - 14}l18-36h52l-18 36z`}
              fill={m.solarOutput > 0 && it.solarPanels === 'ok' ? '#2f4a5c' : '#2a2e33'}
              stroke={C.text}
              strokeWidth="2"
            />
            <path
              d={`M${x + 9} ${GROUND_Y - 32}h52M${x + 30} ${GROUND_Y - 50}l-18 36M${x + 50} ${GROUND_Y - 50}l-18 36`}
              stroke="#4a535c"
              strokeWidth="1.2"
            />
          </g>
        ))}
        {!preview && (
          <path
            d={`M760 ${GROUND_Y}V${BUNKER.y}`}
            stroke={C.wall}
            strokeWidth="3"
            strokeDasharray="6 4"
          />
        )}
      </Item>

      {/* Ventilation stack */}
      <Item
        status={it.ventilation}
        preview={preview}
        label="Ventilation system"
        failX={505}
        failY={70}
      >
        <rect
          x="462"
          y="62"
          width="22"
          height={BUNKER.y - 62 + 8}
          fill={C.wallDark}
          stroke={C.text}
          strokeWidth="2"
        />
        <path d="M454 62h38l-6-12h-26z" fill={C.wall} stroke={C.text} strokeWidth="2" />
        <g transform="translate(473 196)">
          <circle r="20" fill={C.interior} stroke={C.text} strokeWidth="2" />
          <g className={m.ventilating ? styles.spin : undefined}>
            <path
              d="M0 -3c-3-8 0-14 6-14 3 5-1 11-6 14zM3 2c8-1 13 4 10 10-6 1-10-4-10-10zM-3 2c-5 6-12 7-14 2 2-6 9-6 14-2z"
              fill={C.text}
            />
          </g>
        </g>
      </Item>

      {/* Bunker shell */}
      <rect
        x={BUNKER.x}
        y={BUNKER.y}
        width={BUNKER.w}
        height={BUNKER.h}
        rx="8"
        fill={C.interior}
        stroke={C.wall}
        strokeWidth="10"
      />
      {/* Temperature tint and partitions */}
      {cold > 0 && (
        <rect
          x={BUNKER.x + 5}
          y={BUNKER.y + 5}
          width={BUNKER.w - 10}
          height={BUNKER.h - 10}
          fill={C.water}
          opacity={cold}
        />
      )}
      {warm > 0 && (
        <rect
          x={BUNKER.x + 5}
          y={BUNKER.y + 5}
          width={BUNKER.w - 10}
          height={BUNKER.h - 10}
          fill="#c26a2a"
          opacity={warm}
        />
      )}
      <path
        d={`M380 ${BUNKER.y + 5}V${BUNKER.y + 150}M560 ${BUNKER.y + 5}V${BUNKER.y + 150}`}
        stroke={C.wall}
        strokeWidth="6"
      />
      <path
        d={`M${BUNKER.x + 5} ${FLOOR_Y + 6}h${BUNKER.w - 10}`}
        stroke={C.wallDark}
        strokeWidth="6"
      />

      {/* Living quarters */}
      <g>
        <path d="M210 165v26" stroke={C.faint} strokeWidth="2" />
        {m.powered && <path d="M130 196 210 192 290 196 360 330 60 330z" fill="url(#lamp)" />}
        <circle
          cx="210"
          cy="196"
          r="7"
          fill={m.powered ? C.accent : C.wallDark}
          stroke={C.faint}
          strokeWidth="1.5"
        >
          <title>{m.powered ? 'Lights on' : 'No power for lights'}</title>
        </circle>
        <rect
          x="64"
          y={FLOOR_Y - 34}
          width="130"
          height="22"
          rx="3"
          fill="#2a2e33"
          stroke={C.faint}
          strokeWidth="2"
        />
        <rect x="70" y={FLOOR_Y - 44} width="34" height="12" rx="4" fill="#3a3f46" />
        <path
          d={`M70 ${FLOOR_Y - 12}v12M188 ${FLOOR_Y - 12}v12`}
          stroke={C.faint}
          strokeWidth="3"
        />
        <path
          d={`M250 ${FLOOR_Y - 46}h80M258 ${FLOOR_Y - 46}v46M322 ${FLOOR_Y - 46}v46`}
          stroke={C.faint}
          strokeWidth="3"
        />
        <rect x="262" y={FLOOR_Y - 58} width="14" height="12" fill={C.accentMuted} />
        <Item status={it.radio} preview={preview} label="Radio" failX={326} failY={FLOOR_Y - 80}>
          <path d={`M300 ${FLOOR_Y - 62}l14-22`} stroke={C.text} strokeWidth="2" />
          <rect
            x="288"
            y={FLOOR_Y - 64}
            width="34"
            height="18"
            rx="3"
            fill="#2a2e33"
            stroke={C.text}
            strokeWidth="2"
          />
          <circle cx="313" cy={FLOOR_Y - 55} r="4" fill="none" stroke={C.faint} strokeWidth="1.5" />
          <circle
            cx="296"
            cy={FLOOR_Y - 55}
            r="2.5"
            fill={m.radio === 'off' ? C.wallDark : C.good}
            className={m.radio === 'live' ? styles.blink : undefined}
          />
          {m.radio === 'live' && (
            <path
              d={`M318 ${FLOOR_Y - 90}a8 8 0 0 1 8 8M318 ${FLOOR_Y - 98}a16 16 0 0 1 16 16`}
              fill="none"
              stroke={C.good}
              strokeWidth="1.5"
              className={styles.blink}
            />
          )}
        </Item>

        <Item
          status={it.medicalSupplies}
          preview={preview}
          label="Medical supplies"
          failX={366}
          failY={216}
        >
          <rect
            x="316"
            y="214"
            width="48"
            height="38"
            rx="3"
            fill="#2a2e33"
            stroke={C.light}
            strokeWidth="2"
          />
          <path d="M340 222v22M329 233h22" stroke={C.danger} strokeWidth="5" />
          <rect x="316" y="254" width={48 * m.levels.medical} height="4" fill={C.good} />
        </Item>
      </g>

      {/* Stores */}
      <g>
        {[250, 310, FLOOR_Y].map((y) => (
          <path key={y} d={`M396 ${y}h148`} stroke={C.faint} strokeWidth="3" />
        ))}
        {Array.from({ length: Math.ceil(m.levels.food * 12) }, (_, i) => (
          <rect
            key={i}
            x={402 + (i % 4) * 35}
            y={(i < 4 ? 250 : i < 8 ? 310 : FLOOR_Y) - 26}
            width="30"
            height="26"
            rx="2"
            fill="#5a4a33"
            stroke={C.accentMuted}
            strokeWidth="1.5"
          />
        ))}
        <Label x={470} y={194}>
          STORES
        </Label>
      </g>

      {/* Water store: jerrycans, one per twelfth of a year's supply */}
      <g>
        <title>Drinking water</title>
        {[FLOOR_Y - 42, FLOOR_Y - 84].map((y) => (
          <path key={y} d={`M584 ${y}h106`} stroke={C.faint} strokeWidth="3" />
        ))}
        {Array.from({ length: Math.ceil(m.levels.water * 9) }, (_, i) => {
          const x = 588 + (i % 3) * 34;
          const y = FLOOR_Y - Math.floor(i / 3) * 42 - 36;
          return (
            <g key={i}>
              <rect
                x={x}
                y={y}
                width="28"
                height="36"
                rx="4"
                fill={C.water}
                stroke={C.waterLight}
                strokeWidth="1.5"
              />
              <rect x={x + 9} y={y - 5} width="10" height="6" rx="1" fill={C.waterLight} />
            </g>
          );
        })}
        <Label x={636} y={FLOOR_Y - 140}>
          WATER
        </Label>
      </g>
      <Item
        status={it.rainCollector}
        preview={preview}
        label="Rain collector"
        failX={340}
        failY={64}
      >
        <path d={`M318 ${GROUND_Y}v-26M362 ${GROUND_Y}v-26`} stroke={C.faint} strokeWidth="3" />
        <path
          d={`M296 ${GROUND_Y - 44}h88l-26 18h-36z`}
          fill="#2a2e33"
          stroke={C.text}
          strokeWidth="2"
        />
        <path
          d={`M340 ${GROUND_Y - 26}V140H716V200`}
          fill="none"
          stroke={C.waterLight}
          strokeWidth="3"
          strokeDasharray={preview ? undefined : '1 0'}
          opacity="0.7"
        />
        <rect
          x="698"
          y="200"
          width="38"
          height="70"
          rx="6"
          fill="#1d2730"
          stroke={C.text}
          strokeWidth="2"
        />
        <path
          d="M706 212h22l-8 10v10l-6 3v-13z"
          fill="none"
          stroke={C.waterLight}
          strokeWidth="1.6"
        />
        {m.raining && it.rainCollector === 'ok' && (
          <circle className={styles.drip} cx="717" cy="262" r="2.5" fill={C.waterLight} />
        )}
      </Item>

      {/* Power room */}
      <rect
        x="756"
        y="214"
        width="58"
        height="76"
        rx="4"
        fill="#24292e"
        stroke={C.faint}
        strokeWidth="2"
      >
        <title>Base battery</title>
      </rect>
      <Item
        status={it.batteryStorage}
        preview={preview}
        label="Battery storage"
        failX={900}
        failY={214}
      >
        <rect
          x="820"
          y="206"
          width="86"
          height="84"
          rx="4"
          fill="#24292e"
          stroke={C.text}
          strokeWidth="2"
        />
        {[834, 856, 878].map((x) => (
          <rect key={x} x={x} y="214" width="16" height="8" fill={C.faint} />
        ))}
      </Item>
      <g>
        <rect x="760" y="300" width="146" height="8" rx="2" fill={C.wallDark} />
        <rect
          x="760"
          y="300"
          width={146 * m.levels.battery}
          height="8"
          rx="2"
          fill={m.levels.battery > 0.4 ? C.good : m.levels.battery > 0.15 ? C.accent : C.danger}
        />
        <Label x={833} y={322}>
          {`BATTERY ${Math.round(m.levels.battery * 100)}%`}
        </Label>
      </g>
      <Item
        status={it.backupGenerator}
        preview={preview}
        label="Backup generator"
        failX={904}
        failY={346}
      >
        <rect
          x="770"
          y={FLOOR_Y - 52}
          width="120"
          height="52"
          rx="5"
          fill="#2b2a26"
          stroke={C.text}
          strokeWidth="2"
        />
        <circle cx="800" cy={FLOOR_Y - 26} r="12" fill="none" stroke={C.faint} strokeWidth="2" />
        <path
          d={`M836 ${FLOOR_Y - 40}h40M836 ${FLOOR_Y - 30}h40M836 ${FLOOR_Y - 20}h40`}
          stroke={C.faint}
          strokeWidth="2"
        />
        <path
          d={`M880 ${FLOOR_Y - 52}V120h20V${GROUND_Y - 34}`}
          fill="none"
          stroke={C.faint}
          strokeWidth="5"
        />
        {m.generatorRunning && (
          <g fill="#6c7076" className={styles.smoke}>
            <circle cx="900" cy="62" r="8" />
            <circle cx="912" cy="46" r="10" />
          </g>
        )}
        <circle
          cx="876"
          cy={FLOOR_Y - 44}
          r="3.5"
          fill={m.generatorRunning ? C.accent : C.wallDark}
        />
      </Item>

      {/* Occupant */}
      <Occupant model={m} />

      {/* Damage and atmosphere */}
      {CRACKS.slice(0, crackCount).map((d) => (
        <path key={d} d={d} fill="none" stroke="#0b0c0d" strokeWidth="3" strokeLinejoin="round">
          <title>Structural damage</title>
        </path>
      ))}
      {m.humidity > 75 &&
        [100, 180, 420, 520, 640, 860].map((x) => (
          <circle key={x} cx={x} cy={BUNKER.y + 12} r="2.2" fill={C.waterLight} opacity="0.7" />
        ))}
      {haze > 0 && (
        <rect
          x={BUNKER.x + 5}
          y={BUNKER.y + 5}
          width={BUNKER.w - 10}
          height={BUNKER.h - 10}
          fill="#8a8f96"
          opacity={haze}
          pointerEvents="none"
        />
      )}

      {preview && (
        <Label x={480} y={432}>
          DASHED OUTLINES = AVAILABLE, NOT INSTALLED
        </Label>
      )}
    </svg>
  );
}

/** Feet position of the standing survivor for each spot. */
const SPOTS: Record<OccupantSpot, { x: number; y: number }> = {
  bed: { x: 150, y: FLOOR_Y },
  table: { x: 224, y: FLOOR_Y },
  center: { x: 360, y: FLOOR_Y },
  stores: { x: 470, y: FLOOR_Y },
  water: { x: 655, y: FLOOR_Y },
  power: { x: 740, y: FLOOR_Y },
  // Foot of the access ladder: surface kit is serviced from the shaft, not outside.
  hatch: { x: 196, y: FLOOR_Y },
};

/**
 * The survivor. Standing figures glide between spots (CSS transition) and swing their legs while
 * the move lasts; asleep or dead, they lie on the bed; away, they head off across the surface.
 */
function Occupant({ model }: { model: ShelterViewModel }) {
  const occ = model.occupant;
  const color = !occ.alive
    ? C.faint
    : occ.condition === 'critical'
      ? C.danger
      : occ.condition === 'poor'
        ? C.accent
        : C.light;

  // The standing figure stays mounted while asleep, parked by the bed and hidden: on waking it
  // gets up and walks from there (a fresh element would slide in from the corner of the view).
  const lying = occ.asleep || !occ.alive;
  const lyingFigure = (
    <g>
      <title>{!occ.alive ? 'Deceased' : 'Sleeping'}</title>
      <g fill={color}>
        <circle cx="92" cy={FLOOR_Y - 48} r="9" />
        <rect x="104" y={FLOOR_Y - 54} width="78" height="16" rx="7" />
      </g>
      {occ.alive && (
        <text x="120" y={FLOOR_Y - 72} className={styles.zzz}>
          z z
        </text>
      )}
    </g>
  );
  const spot = occ.away ? { x: 40, y: GROUND_Y } : lying ? SPOTS.bed : SPOTS[occ.spot];
  const scale = spot.y === GROUND_Y ? 0.62 : 1;
  return (
    <>
      {lying && lyingFigure}
      <g
        className={styles.person}
        visibility={lying ? 'hidden' : 'visible'}
        style={{ transform: `translate(${spot.x}px, ${spot.y}px) scale(${scale})` }}
      >
        <title>{occ.away ? 'Outside, searching for supplies' : 'Awake'}</title>
        {/* Keyed by spot so the stride animation replays on every move. */}
        <g key={`${occ.spot}-${occ.away ? 'away' : 'in'}`} fill={color} className={styles.body}>
          <circle cx="0" cy="-96" r="11" />
          <path d="M-10 -82h20l4 44h-28z" />
          <path className={styles.legL} d="M-8 -38l-2 38h8l4-36z" />
          <path className={styles.legR} d="M8 -38l2 38h-8l-4-36z" />
          <path
            d="M-10 -80l-12 30M10 -80l12 30"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
          />
          {occ.away && <rect x="8" y="-84" width="16" height="30" rx="4" fill={C.accentMuted} />}
        </g>
        {occ.away && (
          <text x="30" y="-120" className={styles.awayLabel}>
            SEARCHING
          </text>
        )}
      </g>
    </>
  );
}
