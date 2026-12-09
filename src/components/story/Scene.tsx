import type { SceneId } from '@/types/story.types';
import type { ReactNode } from 'react';
import {
  box,
  facet,
  HELI,
  personTris,
  RESCUER,
  rnd,
  shade,
  SOLDIER,
  SURVIVOR,
  TRUCK,
  type Outfit,
  type Pose,
  type Tri,
} from '../shelter/lowpoly';
import { Tris } from '../shelter/Tris';
import styles from './Scene.module.css';

/**
 * Low-poly illustrations for the intro and for trips outside (640×280), drawn with the same kit
 * as the shelter view: every shape is flat-shaded triangles.
 */

const W = 640;
const H = 280;
const GROUND = 222;
/** The sky above this line is drawn but not framed: scenes show the band where things happen. */
const VIEW_TOP = 50;
/** Survivors are drawn at this scale (the kit's people are about 205 units tall). */
const PERSON = 0.42;

type Sky = 'dawn' | 'day' | 'dusk' | 'night' | 'fire';
const SKIES: Record<Sky, [string, string]> = {
  dawn: ['#3a2a22', '#b8692e'],
  day: ['#46525e', '#8a8f86'],
  dusk: ['#24262c', '#6a4a34'],
  night: ['#0f1012', '#1e2228'],
  fire: ['#1a1412', '#6a3018'],
};

function Frame({ id, sky, children }: { id: SceneId; sky: Sky; children: ReactNode }) {
  const [top, bottom] = SKIES[sky];
  return (
    <svg
      className={styles.scene}
      viewBox={`0 ${VIEW_TOP} ${W} ${H - VIEW_TOP}`}
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-label={id}
    >
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#sky-${id})`} />
      {children}
    </svg>
  );
}

/* ------------------------------------------------------------- pieces */

type Pt = [number, number];

/** A block of flats, front face plus a receding side, standing on the ground line. */
function building(
  x: number,
  w: number,
  h: number,
  col: string,
  seed: number,
  { broken = false, lit = 0 }: { broken?: boolean; lit?: number } = {},
): Tri[] {
  const top = GROUND - h;
  const front: Pt[] = [[x, GROUND]];
  if (broken) {
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const bite = i === 0 || i === steps ? rnd(seed + i) * 18 : 8 + rnd(seed + i) * h * 0.35;
      front.push([x + (w * i) / steps, top + bite]);
    }
  } else {
    front.push([x, top], [x + w, top]);
  }
  front.push([x + w, GROUND]);
  const d = Math.max(8, w * 0.22);
  const sideTop = broken ? top + 10 + rnd(seed + 9) * 20 : top;
  const t: Tri[] = [
    ...facet(
      [
        [x + w, sideTop],
        [x + w + d, sideTop + d * 0.35],
        [x + w + d, GROUND],
        [x + w, GROUND],
      ],
      shade(col, 0.72),
      0.05,
      seed + 20,
    ),
    ...facet(front, col, 0.12, seed),
  ];
  // Windows: a grid, some dark, some lit, some blown out.
  const cols = Math.max(1, Math.floor((w - 8) / 14));
  const rows = Math.floor((h - 16) / 18);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = seed * 7 + r * 13 + c;
      const wy = GROUND - 16 - r * 18 - 10;
      if (broken && wy < top + h * 0.4) continue;
      const roll = rnd(k);
      if (roll < 0.25) continue;
      const fill = roll > 1 - lit ? '#e8a23c' : shade(col, 0.55);
      t.push(...box(x + 6 + c * 14, wy, 7, 9, fill));
    }
  }
  return t;
}

function puff(cx: number, cy: number, r: number, seed: number): Tri[] {
  return facet(
    Array.from({ length: 7 }, (_, i): Pt => {
      const a = (i / 7) * Math.PI * 2;
      const rr = r * (0.8 + rnd(seed + i) * 0.35);
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8];
    }),
    '#5b6068',
    0.2,
    seed,
  );
}

function Smoke({ x, h = 120, seed = 1 }: { x: number; h?: number; seed?: number }) {
  return (
    <g opacity="0.45" className={styles.smoke}>
      <Tris
        tris={[
          ...puff(x, GROUND - h * 0.35, 18, seed),
          ...puff(x + 12, GROUND - h * 0.6, 24, seed + 10),
          ...puff(x - 6, GROUND - h * 0.85, 30, seed + 20),
          ...puff(x + 20, GROUND - h, 34, seed + 30),
        ]}
      />
    </g>
  );
}

/** The ground strip, split into shaded triangles. */
function groundTris(col: string, seed = 0): Tri[] {
  const t: Tri[] = [];
  const step = 40;
  for (let x = 0; x < W; x += step) {
    const k = seed + x;
    const y = GROUND + 14 + rnd(k) * 14;
    t.push(
      [`${x},${GROUND} ${x + step},${GROUND} ${x + step / 2},${y}`, shade(col, 1.1 + rnd(k) * 0.1)],
      [`${x},${GROUND} ${x + step / 2},${y} ${x},${H}`, shade(col, 0.9)],
      [`${x + step},${GROUND} ${x + step},${H} ${x + step / 2},${y}`, shade(col, 0.82)],
      [`${x},${H} ${x + step / 2},${y} ${x + step},${H}`, shade(col, 0.72)],
    );
  }
  return t;
}

function Ground({ color = '#2a2824', seed = 0 }: { color?: string; seed?: number }) {
  return <Tris tris={groundTris(color, seed)} />;
}

const RUBBLE: Tri[] = [
  ...facet(
    [
      [40, 222],
      [52, 208],
      [70, 204],
      [86, 210],
      [100, 206],
      [116, 222],
    ],
    '#4a4f56',
    0.2,
    500,
  ),
  ...facet(
    [
      [180, 222],
      [194, 210],
      [214, 212],
      [226, 204],
      [258, 222],
    ],
    '#3f444b',
    0.2,
    510,
  ),
  ...facet(
    [
      [430, 222],
      [446, 210],
      [466, 214],
      [486, 202],
      [512, 222],
    ],
    '#4a4f56',
    0.2,
    520,
  ),
  ...facet(
    [
      [560, 222],
      [572, 214],
      [596, 212],
      [608, 222],
    ],
    '#3f444b',
    0.2,
    530,
  ),
  ...facet(
    [
      [120, 220],
      [138, 212],
      [142, 218],
      [124, 224],
    ],
    '#6b5a44',
    0.05,
    540,
  ),
  ...facet(
    [
      [350, 216],
      [374, 212],
      [376, 219],
      [352, 222],
    ],
    '#5a5f66',
    0.05,
    550,
  ),
];

function Rubble() {
  return <Tris tris={RUBBLE} />;
}

const OUTSIDE: Outfit = { ...SURVIVOR, hood: '#3b3f47', pack: '#8a6a42' };
delete OUTSIDE.hat;

/** A low-poly person; (x, y) is the point between the feet. */
function Person({
  x,
  y = GROUND,
  pose = 'stand',
  outfit = OUTSIDE,
  scale = 1,
  seed = 3,
  flip = false,
}: {
  x: number;
  y?: number;
  pose?: Pose;
  outfit?: Outfit;
  scale?: number;
  seed?: number;
  flip?: boolean;
}) {
  const t = personTris(outfit, pose, seed);
  const s = PERSON * scale;
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <Tris tris={[...t.legL, ...t.legR]} />
      <g transform={`translate(0 ${t.drop})`}>
        <Tris tris={t.body} />
      </g>
    </g>
  );
}

/** A wooden supply crate, low-poly: front, lid and side. */
function crate(x: number, y: number, seed: number): Tri[] {
  const wood = '#9a7442';
  return [
    ...facet(
      [
        [x + 24, y],
        [x + 30, y - 5],
        [x + 30, y + 17],
        [x + 24, y + 22],
      ],
      shade(wood, 0.7),
      0.05,
      seed + 1,
    ),
    ...facet(
      [
        [x, y],
        [x + 6, y - 5],
        [x + 30, y - 5],
        [x + 24, y],
      ],
      shade(wood, 1.2),
      0.05,
      seed + 2,
    ),
    ...facet(
      [
        [x, y],
        [x + 24, y],
        [x + 24, y + 22],
        [x, y + 22],
      ],
      wood,
      0.12,
      seed,
    ),
    ...box(x, y + 9, 24, 3, shade(wood, 0.62)),
    ...box(x + 10, y, 3, 22, shade(wood, 0.62)),
  ];
}

function Crates({ x, n, glow = false }: { x: number; n: number; glow?: boolean }) {
  const spots = [
    [0, 0],
    [28, 0],
    [56, 0],
    [14, -26],
    [42, -26],
    [28, -52],
  ].slice(0, n);
  return (
    <g>
      {glow && (
        <ellipse cx={x + 42} cy={GROUND - 24} rx="86" ry="50" fill="#e8a23c" opacity="0.2" />
      )}
      <Tris
        tris={spots.flatMap(([dx = 0, dy = 0], i) => crate(x + dx, GROUND - 22 + dy, 600 + i * 9))}
      />
    </g>
  );
}

function Helicopter({ x, y, scale = 2.2 }: { x: number; y: number; scale?: number }) {
  return (
    <g className={styles.hover}>
      <g transform={`translate(${x} ${y}) scale(${scale})`}>
        <Tris tris={HELI} />
      </g>
    </g>
  );
}

/** The shelter hatch on the ground at x: a concrete collar and the steel lid. */
function hatchTris(x: number, open: boolean): Tri[] {
  const t: Tri[] = [
    ...facet(
      [
        [x - 34, GROUND],
        [x - 28, GROUND - 8],
        [x + 28, GROUND - 8],
        [x + 34, GROUND],
      ],
      '#6b6f73',
      0.1,
      700,
    ),
  ];
  if (open) {
    t.push(
      ...facet(
        [
          [x - 30, GROUND - 8],
          [x - 44, GROUND - 56],
          [x - 37, GROUND - 58],
          [x - 23, GROUND - 9],
        ],
        '#8c9196',
        0.08,
        710,
      ),
    );
  } else {
    t.push(...box(x - 28, GROUND - 14, 56, 6, '#8c9196'));
  }
  return t;
}

/** The open shaft under the hatch, lit from below, with its ladder. */
function Shaft({ x }: { x: number }) {
  return (
    <g>
      <rect x={x - 22} y={GROUND} width="44" height={H - GROUND} fill="#0f1012" />
      <rect x={x - 22} y={GROUND} width="44" height={H - GROUND} fill="#e8a23c" opacity="0.25" />
      <Tris
        tris={[
          ...box(x - 16, GROUND, 4, H - GROUND, '#7c8186'),
          ...box(x + 12, GROUND, 4, H - GROUND, '#7c8186'),
          ...[10, 24, 38, 52].flatMap((d) => box(x - 16, GROUND + d, 32, 3, '#8c9196')),
        ]}
      />
    </g>
  );
}

function Hatch({ x, open = true }: { x: number; open?: boolean }) {
  return <Tris tris={hatchTris(x, open)} />;
}

/* ------------------------------------------------------------- skylines */

const CITY: Tri[] = [
  [20, 40, 92, 1],
  [70, 50, 120, 2],
  [134, 38, 80, 3],
  [180, 56, 146, 4],
  [250, 44, 110, 5],
  [304, 60, 132, 6],
  [380, 40, 96, 7],
  [430, 58, 124, 8],
  [500, 42, 88, 9],
  [552, 54, 114, 10],
].flatMap(([x = 0, w = 0, h = 0, s = 0]) =>
  building(x, w, h, s % 2 ? '#262a30' : '#2e3238', s * 11, { lit: 0.35 }),
);

const BROKEN_CITY = (col: string): Tri[] =>
  [
    [6, 46, 70, 1],
    [64, 52, 110, 2],
    [130, 40, 60, 3],
    [178, 58, 128, 4],
    [252, 44, 78, 5],
    [306, 62, 116, 6],
    [384, 40, 70, 7],
    [432, 56, 104, 8],
    [504, 44, 66, 9],
    [556, 56, 96, 10],
  ].flatMap(([x = 0, w = 0, h = 0, s = 0]) =>
    building(x, w, h, s % 2 ? col : shade(col, 1.12), s * 17, { broken: true }),
  );

const RUINED = BROKEN_CITY('#33373d');
const RUINED_DARK = BROKEN_CITY('#24272c');

/* ------------------------------------------------------------- scenes */

function sun(cx: number, cy: number, r: number, col: string): Tri[] {
  return facet(
    Array.from({ length: 10 }, (_, i): Pt => {
      const a = (i / 10) * Math.PI * 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }),
    col,
    0.25,
    800,
  );
}

const BIRDS = 'M80 70l8-6 8 4 8-4 8 6M108 60l6-5 6 3 6-3 6 5M520 78l7-5 7 3 7-3 7 5';

function Dawn() {
  return (
    <Frame id="dawn" sky="dawn">
      <Tris tris={sun(470, 190, 46, '#eb9a38')} />
      <Tris tris={CITY} />
      <Ground color="#1c1d20" />
      <path d={BIRDS} fill="none" stroke="#1e2125" strokeWidth="2" strokeLinejoin="round" />
    </Frame>
  );
}

const TILTED: [number, number, number, number, number][] = [
  [30, 60, 102, -8, 1],
  [120, 70, 142, 5, 2],
  [250, 56, 122, -3, 3],
  [380, 64, 152, 9, 4],
  [500, 80, 112, -6, 5],
];

/** A crack opening in the road: a zigzag that widens at the surface. */
const CRACK_PATH: Pt[] = [
  [318, 222],
  [330, 232],
  [316, 242],
  [334, 254],
  [322, 266],
  [330, 280],
];
const CRACK: Tri[] = facet(
  [
    ...CRACK_PATH.map(([x, y], i): Pt => [x - 14 + i * 2.2, y]),
    ...CRACK_PATH.map(([x, y], i): Pt => [x + 14 - i * 2.2, y]).reverse(),
  ],
  '#d98a2b',
  0.05,
  820,
);

const FALLING: Tri[] = [
  ...facet(
    [
      [160, 150],
      [172, 146],
      [176, 156],
      [164, 160],
    ],
    '#8a8f96',
    0.1,
    830,
  ),
  ...facet(
    [
      [420, 130],
      [430, 128],
      [432, 137],
      [421, 139],
    ],
    '#8a8f96',
    0.1,
    834,
  ),
  ...facet(
    [
      [290, 170],
      [298, 168],
      [300, 176],
      [290, 177],
    ],
    '#8a8f96',
    0.1,
    838,
  ),
];

function Quake() {
  return (
    <Frame id="quake" sky="fire">
      <g className={styles.shake}>
        {TILTED.map(([x, w, h, deg, s]) => (
          <g key={s} transform={`rotate(${deg} ${x + w / 2} ${GROUND})`}>
            <Tris tris={building(x, w, h, '#2a2d32', 40 + s * 13, { broken: s % 2 === 0 })} />
          </g>
        ))}
      </g>
      <Smoke x={210} h={150} seed={11} />
      <Smoke x={470} h={130} seed={51} />
      <Ground color="#25221e" />
      <Tris tris={CRACK} />
      <g className={styles.fall}>
        <Tris tris={FALLING} />
      </g>
    </Frame>
  );
}

function Ruins() {
  return (
    <Frame id="ruins" sky="dusk">
      <Tris tris={RUINED_DARK} />
      <Smoke x={120} h={170} seed={21} />
      <Smoke x={380} h={190} seed={61} />
      <Smoke x={560} h={140} seed={91} />
      <ellipse cx="380" cy="214" rx="60" ry="14" fill="#d4643f" opacity="0.35" />
      <Ground />
      <Rubble />
    </Frame>
  );
}

function HatchScene() {
  return (
    <Frame id="hatch" sky="dusk">
      <Tris tris={RUINED} />
      <Smoke x={500} h={150} seed={31} />
      <Ground color="#2e2a24" />
      <Rubble />
      <Shaft x={320} />
      <Hatch x={320} />
      <Person x={320} y={GROUND + 36} scale={0.8} pose="reach" />
    </Frame>
  );
}

/** The end of the wait: soldiers at the open hatch, a truck waiting, the survivor climbing out. */
function ExtractionScene() {
  return (
    <Frame id="extraction" sky="dawn">
      <Tris tris={RUINED_DARK} />
      <Ground color="#2e2a24" />
      <Rubble />
      <g transform={`translate(70 ${GROUND}) scale(1.6)`}>
        <Tris tris={TRUCK} />
      </g>
      <circle cx="238" cy={GROUND - 38} r="3" fill="#eb9a38" className={styles.blink} />
      <Shaft x={360} />
      <Hatch x={360} />
      <Person x={360} y={GROUND + 22} scale={0.8} pose="wave" />
      <Person x={416} outfit={SOLDIER} pose="wave" seed={11} flip />
      <Person x={466} outfit={SOLDIER} seed={12} />
    </Frame>
  );
}

const DESK: Tri[] = [
  ...facet(
    [
      [180, 190],
      [196, 180],
      [476, 180],
      [460, 190],
    ],
    '#5a4a3a',
    0.05,
    850,
  ),
  ...box(180, 190, 280, 10, '#4a3d30'),
  ...box(196, 200, 8, 50, '#3a2f25'),
  ...box(436, 200, 8, 50, '#3a2f25'),
  // Receiver.
  ...facet(
    [
      [270, 150],
      [280, 144],
      [380, 144],
      [370, 150],
    ],
    '#7a7f86',
    0.05,
    860,
  ),
  ...facet(
    [
      [370, 150],
      [380, 144],
      [380, 184],
      [370, 190],
    ],
    '#4a4e54',
    0.05,
    864,
  ),
  ...box(270, 150, 100, 40, '#5f646b'),
  ...facet(
    Array.from({ length: 8 }, (_, i): Pt => {
      const a = (i / 8) * Math.PI * 2;
      return [292 + Math.cos(a) * 10, 170 + Math.sin(a) * 10];
    }),
    '#2a2e33',
    0.15,
    868,
  ),
  ...box(312, 160, 46, 8, '#2a2e33'),
  ...box(318, 162, 6, 4, '#e8a23c'),
  ...facet(
    [
      [348, 150],
      [366, 112],
      [370, 114],
      [352, 150],
    ],
    '#8c9196',
    0.05,
    872,
  ),
  // Mug.
  ...box(410, 166, 14, 14, '#a14a3a'),
  ...box(424, 169, 4, 8, '#7f3a2e'),
  // Floor.
  ...box(0, 250, W, 30, '#1e2125'),
];

function RadioScene() {
  return (
    <Frame id="radio" sky="night">
      <rect x="0" y="0" width={W} height={H} fill="#16181b" />
      <Tris
        tris={Array.from({ length: 8 }, (_, i) =>
          box(i * 80, 0, 80, 250, shade('#1e2125', 0.9 + rnd(i + 900) * 0.25)),
        ).flat()}
      />
      <path d="M200 0h240l60 150H140z" fill="#e8a23c" opacity="0.08" />
      <Tris
        tris={[
          ...box(316, 0, 8, 14, '#3b3f47'),
          ...facet(
            [
              [306, 14],
              [334, 14],
              [328, 26],
              [312, 26],
            ],
            '#eb9a38',
            0.1,
            880,
          ),
        ]}
      />
      <Tris tris={DESK} />
      <circle cx="362" cy="180" r="3" fill="#7f9a74" className={styles.blink} />
      <g
        fill="none"
        stroke="#e8a23c"
        strokeWidth="3"
        strokeLinecap="round"
        className={styles.waves}
      >
        <path d="M384 104c10 8 10 22 0 30" />
        <path d="M398 94c16 14 16 36 0 50" />
        <path d="M412 84c22 20 22 50 0 70" />
      </g>
    </Frame>
  );
}

function Outside({ id, children, sky = 'day' }: { id: SceneId; children: ReactNode; sky?: Sky }) {
  return (
    <Frame id={id} sky={sky}>
      <Tris tris={RUINED} />
      <Smoke x={90} h={130} seed={41} />
      <Ground />
      <Rubble />
      {children}
    </Frame>
  );
}

/** A dropped backpack: all that was found of them. */
const PACK: Tri[] = [
  ...facet(
    [
      [302, 222],
      [304, 204],
      [316, 198],
      [330, 204],
      [332, 222],
    ],
    '#6b5232',
    0.15,
    890,
  ),
  ...box(306, 210, 22, 5, '#4f3b22'),
];

const SCENES: Record<SceneId, () => ReactNode> = {
  dawn: Dawn,
  quake: Quake,
  ruins: Ruins,
  hatch: HatchScene,
  extraction: ExtractionScene,
  radio: RadioScene,
  outside: () => (
    <Outside id="outside">
      <Hatch x={140} />
      <Person x={300} pose="walk" flip />
    </Outside>
  ),
  cache: () => (
    <Outside id="cache">
      <Crates x={330} n={6} glow />
      <Person x={260} pose="wave" />
    </Outside>
  ),
  supplies: () => (
    <Outside id="supplies">
      <Crates x={350} n={3} />
      <Person x={300} pose="carry" />
    </Outside>
  ),
  scraps: () => (
    <Outside id="scraps">
      <Crates x={360} n={1} />
      <Person x={310} pose="reach" />
    </Outside>
  ),
  nothing: () => (
    <Outside id="nothing" sky="dusk">
      <Person x={320} pose="slump" />
    </Outside>
  ),
  injured: () => (
    <Outside id="injured" sky="dusk">
      <Person x={320} pose="kneel" />
      <circle cx="336" cy={GROUND - 12} r="5" fill="#c4553f" />
      <g className={styles.fall}>
        <Tris tris={FALLING} />
      </g>
    </Outside>
  ),
  rescued: () => (
    <Outside id="rescued">
      <path d="M390 110L310 222h160z" fill="#e4e1da" opacity="0.08" />
      <Helicopter x={390} y={86} />
      <Person x={250} pose="wave" />
      <Person x={430} outfit={RESCUER} seed={13} flip />
      <Person x={474} outfit={RESCUER} seed={14} />
    </Outside>
  ),
  killed: () => (
    <Frame id="killed" sky="night">
      <Tris tris={RUINED_DARK} />
      <Ground color="#1a1a1a" />
      <Rubble />
      <Tris tris={PACK} />
    </Frame>
  ),
};

export function Scene({ id }: { id: SceneId }) {
  const Draw = SCENES[id];
  return <Draw />;
}
