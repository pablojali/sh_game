/**
 * Low-poly drawing kit for the shelter view. Every shape is split into flat triangles, each shaded
 * by which way it faces (light from the top left), so plain SVG reads as a faceted 3D model.
 * Geometry is deterministic: the same inputs always give the same triangles.
 */

/** One flat triangle: SVG points and fill colour. */
export type Tri = readonly [points: string, fill: string];
type Pt = readonly [number, number];

const LIGHT: Pt = [-0.55, -0.83];

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  return (
    '#' +
    [n >> 16, (n >> 8) & 255, n & 255]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v * k)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** Deterministic noise in [0, 1). */
export function rnd(i: number): number {
  const x = Math.sin(i * 12.9898 + 7.1) * 43758.5453;
  return x - Math.floor(x);
}

const pts = (...p: Pt[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** A block: two triangles in two tones. */
export function box(x: number, y: number, w: number, h: number, c: string): Tri[] {
  return [
    [pts([x, y], [x + w, y], [x, y + h]), shade(c, 1.06)],
    [pts([x + w, y], [x + w, y + h], [x, y + h]), shade(c, 0.8)],
  ];
}

/** A fan of triangles from a point pulled toward the light: a cut gem. */
export function facet(poly: Pt[], col: string, pull = 0.18, seed = 0): Tri[] {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of poly) {
    cx += x;
    cy += y;
  }
  cx /= poly.length;
  cy /= poly.length;
  const xs = poly.map(([x]) => x);
  const span = Math.max(...xs) - Math.min(...xs);
  const c: Pt = [cx + LIGHT[0] * span * pull, cy + LIGHT[1] * span * pull * 0.6];
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length] as Pt;
    const mx = (a[0] + b[0]) / 2 - c[0];
    const my = (a[1] + b[1]) / 2 - c[1];
    const d = (mx * LIGHT[0] + my * LIGHT[1]) / (Math.hypot(mx, my) || 1);
    return [pts(c, a, b), shade(col, 1 + 0.2 * d + (rnd(seed + i) - 0.5) * 0.08)] as const;
  });
}

/** A limb between two joints, tapering from w1 to w2. */
function limb(p: Pt, q: Pt, w1: number, w2: number, col: string, seed: number): Tri[] {
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const wm = ((w1 + w2) / 2) * 1.08;
  const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  return facet(
    [
      [p[0] + nx * w1, p[1] + ny * w1],
      [m[0] + nx * wm, m[1] + ny * wm],
      [q[0] + nx * w2, q[1] + ny * w2],
      [q[0] - nx * w2, q[1] - ny * w2],
      [m[0] - nx * wm, m[1] - ny * wm],
      [p[0] - nx * w1, p[1] - ny * w1],
    ],
    col,
    0.05,
    seed,
  );
}

/* ------------------------------------------------------------------ people */

export type Pose = 'stand' | 'reach' | 'carry' | 'sit' | 'walk' | 'wave' | 'kneel' | 'slump';
interface Joints {
  hip: readonly [Pt, Pt];
  knee: readonly [Pt, Pt];
  ankle: readonly [Pt, Pt];
  sh: readonly [Pt, Pt];
  el: readonly [Pt, Pt];
  wr: readonly [Pt, Pt];
  /** How far the upper body (drawn in its standing frame, arms included) sinks: sitting, kneeling. */
  drop?: number;
}
const LEGS = {
  hip: [
    [-11, -96],
    [11, -96],
  ],
  knee: [
    [-13, -54],
    [13, -54],
  ],
  ankle: [
    [-13, -15],
    [13, -15],
  ],
} as const;
const POSES: Record<Pose, Joints> = {
  stand: {
    ...LEGS,
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-36, -114],
      [36, -114],
    ],
    wr: [
      [-41, -84],
      [41, -84],
    ],
  },
  reach: {
    ...LEGS,
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-36, -114],
      [52, -136],
    ],
    wr: [
      [-41, -84],
      [80, -128],
    ],
  },
  carry: {
    ...LEGS,
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-32, -114],
      [32, -114],
    ],
    wr: [
      [-20, -98],
      [20, -98],
    ],
  },
  sit: {
    hip: [
      [-11, -70],
      [11, -70],
    ],
    knee: [
      [-15, -64],
      [15, -64],
    ],
    ankle: [
      [-15, -15],
      [15, -15],
    ],
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-34, -112],
      [34, -112],
    ],
    wr: [
      [-16, -104],
      [16, -104],
    ],
    drop: 28,
  },
  walk: {
    hip: [
      [-10, -96],
      [10, -96],
    ],
    knee: [
      [-22, -56],
      [12, -52],
    ],
    ankle: [
      [-32, -18],
      [6, -15],
    ],
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-22, -114],
      [38, -116],
    ],
    wr: [
      [-10, -86],
      [50, -90],
    ],
  },
  wave: {
    hip: [
      [-11, -96],
      [11, -96],
    ],
    knee: [
      [-13, -54],
      [13, -54],
    ],
    ankle: [
      [-13, -15],
      [13, -15],
    ],
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-36, -114],
      [48, -176],
    ],
    wr: [
      [-41, -84],
      [56, -206],
    ],
  },
  kneel: {
    hip: [
      [-11, -62],
      [11, -62],
    ],
    knee: [
      [-14, -16],
      [14, -16],
    ],
    ankle: [
      [-14, -8],
      [14, -8],
    ],
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-34, -112],
      [34, -112],
    ],
    wr: [
      [-30, -84],
      [30, -84],
    ],
    drop: 34,
  },
  slump: {
    hip: [
      [-11, -62],
      [11, -62],
    ],
    knee: [
      [-14, -16],
      [14, -16],
    ],
    ankle: [
      [-14, -8],
      [14, -8],
    ],
    sh: [
      [-26, -147],
      [26, -147],
    ],
    el: [
      [-30, -110],
      [30, -110],
    ],
    wr: [
      [-22, -80],
      [22, -80],
    ],
    drop: 40,
  },
};

export interface Outfit {
  jacket: string;
  pants: string;
  collar: string;
  skin: string;
  glove: string;
  boot: string;
  sole: string;
  hat?: 'beanie' | 'cap' | 'helmet';
  hatColor?: string;
  hood?: string;
  zip?: string;
  /** Band across the chest (rescue vests, uniform pockets). */
  band?: string;
  headset?: boolean;
  pack?: string;
}

export const SURVIVOR: Outfit = {
  jacket: '#f07f1d',
  pants: '#2e4fd6',
  collar: '#f2c21b',
  skin: '#e2b089',
  glove: '#9aa0a8',
  boot: '#3b3f47',
  sole: '#f2c21b',
  hat: 'beanie',
  hatColor: '#9aa0a8',
  zip: '#c45f10',
};

export const SOLDIER: Outfit = {
  jacket: '#56603e',
  pants: '#4a5236',
  collar: '#3f4730',
  skin: '#b97f5c',
  glove: '#2b2e26',
  boot: '#26282d',
  sole: '#26282d',
  hat: 'helmet',
  hatColor: '#4a5236',
  band: '#4a5236',
};

export const RESCUER: Outfit = {
  jacket: '#e0332f',
  pants: '#26282d',
  collar: '#f2c21b',
  skin: '#c98c66',
  glove: '#26282d',
  boot: '#26282d',
  sole: '#f2c21b',
  hat: 'helmet',
  hatColor: '#f0f0f0',
  band: '#f2c21b',
};

/** A low-poly person, feet at (0, 0), about 205 units tall, split so the legs can animate. */
export interface PersonTris {
  legL: Tri[];
  legR: Tri[];
  /** Upper body, to be drawn shifted down by `drop`. */
  body: Tri[];
  drop: number;
}

export function personTris(o: Outfit, pose: Pose = 'stand', seed = 3): PersonTris {
  const p = POSES[pose];
  let n = seed * 31;
  const f = (poly: Pt[], col: string, pull = 0.18) => {
    const t = facet(poly, col, pull, n);
    n += poly.length;
    return t;
  };
  const leg = (i: 0 | 1): Tri[] => {
    const [ax, ay] = p.ankle[i];
    const dir = i ? 1 : -1;
    const t = [
      ...limb(p.hip[i], p.knee[i], 10, 8.5, o.pants, n),
      ...limb(p.knee[i], p.ankle[i], 8.5, 7.5, o.pants, n + 6),
    ];
    n += 12;
    return [
      ...t,
      ...f(
        [
          [ax - 9, ay - 6],
          [ax + 9, ay - 6],
          [ax + 10 + dir * 3, ay + 9],
          [ax - 10 + dir * 3, ay + 9],
        ],
        o.boot,
        0.1,
      ),
      ...f(
        [
          [ax - 11 + dir * 3, ay + 9],
          [ax + 11 + dir * 3, ay + 9],
          [ax + 11 + dir * 3, ay + 15],
          [ax - 11 + dir * 3, ay + 15],
        ],
        o.sole,
        0.05,
      ),
    ];
  };
  const legL = leg(0);
  const legR = leg(1);
  const body: Tri[] = [];
  if (o.hood)
    body.push(
      ...f(
        [
          [-20, -158],
          [-22, -186],
          [-13, -205],
          [0, -209],
          [13, -205],
          [22, -186],
          [20, -158],
        ],
        o.hood,
      ),
    );
  if (o.pack)
    body.push(
      ...f(
        [
          [-22, -150],
          [22, -150],
          [24, -96],
          [-24, -96],
        ],
        o.pack,
        0.1,
      ),
    );
  body.push(
    ...f(
      [
        [-27, -153],
        [-14, -156],
        [14, -156],
        [27, -153],
        [25, -122],
        [24, -86],
        [0, -83],
        [-24, -86],
        [-25, -122],
      ],
      o.jacket,
      0.12,
    ),
  );
  if (o.zip) body.push(...box(0, -152, 2, 68, o.zip));
  if (o.band)
    body.push(
      ...f(
        [
          [-25, -128],
          [25, -128],
          [24, -116],
          [-24, -116],
        ],
        o.band,
        0.04,
      ),
    );
  body.push(
    ...f(
      [
        [-14, -152],
        [-10, -163],
        [10, -163],
        [14, -152],
        [0, -146],
      ],
      o.collar,
      0.1,
    ),
  );
  for (const i of [0, 1] as const) {
    body.push(
      ...limb(p.sh[i], p.el[i], 9, 8, o.jacket, n),
      ...limb(p.el[i], p.wr[i], 8, 7, o.jacket, n + 6),
    );
    n += 12;
    const [wx, wy] = p.wr[i];
    body.push(
      ...f(
        [
          [wx - 7, wy - 2],
          [wx + 7, wy - 2],
          [wx + 8, wy + 8],
          [wx + 3, wy + 13],
          [wx - 4, wy + 13],
          [wx - 8, wy + 7],
        ],
        o.glove,
        0.15,
      ),
    );
  }
  if (pose === 'carry')
    body.push(
      ...f(
        [
          [-24, -112],
          [24, -112],
          [26, -82],
          [-26, -82],
        ],
        '#a9824c',
        0.2,
      ),
    );
  // Neck and a faceless head with a nose ridge.
  body.push(
    ...f(
      [
        [-6, -164],
        [6, -164],
        [6, -156],
        [-6, -156],
      ],
      shade(o.skin, 0.8),
      0.05,
    ),
    ...f(
      [
        [-12, -192],
        [12, -192],
        [15, -178],
        [11, -165],
        [0, -159],
        [-11, -165],
        [-15, -178],
      ],
      o.skin,
      0.22,
    ),
    [pts([2, -181], [5, -172], [1, -171]), shade(o.skin, 0.82)],
  );
  if (o.hood) {
    body.push(
      ...f(
        [
          [-16, -186],
          [-11, -198],
          [0, -201],
          [11, -198],
          [16, -186],
          [8, -190],
          [-8, -190],
        ],
        shade(o.hood, 1.05),
        0.05,
      ),
      ...f(
        [
          [16, -186],
          [20, -186],
          [18, -160],
          [13, -164],
        ],
        shade(o.hood, 0.75),
        0.05,
      ),
      ...f(
        [
          [-16, -186],
          [-20, -186],
          [-18, -160],
          [-13, -164],
        ],
        shade(o.hood, 0.95),
        0.05,
      ),
    );
  }
  const hc = o.hatColor ?? '#3b3f47';
  if (o.hat === 'beanie') {
    body.push(
      ...f(
        [
          [-16, -178],
          [-16, -191],
          [-9, -201],
          [0, -204],
          [9, -201],
          [16, -191],
          [16, -178],
        ],
        hc,
      ),
      ...f(
        [
          [-17, -177],
          [17, -177],
          [17, -185],
          [-17, -185],
        ],
        shade(hc, 0.88),
        0.05,
      ),
    );
  } else if (o.hat === 'cap') {
    body.push(
      ...f(
        [
          [-16, -182],
          [-14, -196],
          [0, -202],
          [14, -196],
          [16, -182],
        ],
        hc,
      ),
      ...f(
        [
          [-16, -182],
          [16, -182],
          [26, -178],
          [-4, -178],
        ],
        shade(hc, 0.8),
        0.05,
      ),
    );
  } else if (o.hat === 'helmet') {
    body.push(
      ...f(
        [
          [-18, -180],
          [-17, -194],
          [-9, -204],
          [0, -207],
          [9, -204],
          [17, -194],
          [18, -180],
        ],
        hc,
      ),
      ...f(
        [
          [-20, -178],
          [20, -178],
          [20, -183],
          [-20, -183],
        ],
        shade(hc, 0.8),
        0.05,
      ),
    );
  }
  if (o.headset) {
    body.push(
      ...f(
        [
          [-21, -186],
          [-14, -186],
          [-14, -168],
          [-21, -168],
        ],
        '#2b2e33',
        0.05,
      ),
      ...f(
        [
          [14, -186],
          [21, -186],
          [21, -168],
          [14, -168],
        ],
        '#2b2e33',
        0.05,
      ),
      ...box(-18, -206, 36, 4, '#22252a'),
    );
  }
  return { legL, legR, body, drop: p.drop ?? 0 };
}

/** Greys out an outfit (the deceased). */
export function greyed(o: Outfit): Outfit {
  const g = (c: string) => {
    const v = parseInt(c.slice(1), 16);
    const l = Math.round(
      (((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) * 0.7,
    );
    return '#' + [l, l, l].map((x) => x.toString(16).padStart(2, '0')).join('');
  };
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === 'string' && v.startsWith('#') ? g(v) : v]),
  ) as unknown as Outfit;
}

/**
 * Someone asleep on their side, seen side-on: head at the left, knees a little drawn up. Local
 * frame: the mattress is y = 0 and the figure runs from x = 0 (top of the head) to about x = 205.
 */
export function sleeperTris(o: Outfit, blanket?: string): Tri[] {
  const hc = o.hatColor ?? '#3b3f47';
  const t: Tri[] = [
    // Legs (drawn first: the blanket and the torso overlap them).
    ...limb([112, -22], [152, -30], 11, 9, o.pants, 700),
    ...limb([152, -30], [186, -12], 9, 8, o.pants, 706),
    ...facet(
      [
        [182, -22],
        [198, -24],
        [204, -4],
        [184, -2],
      ],
      o.boot,
      0.1,
      712,
    ),
    ...box(200, -24, 5, 22, o.sole),
    // Torso, back to the room.
    ...facet(
      [
        [38, -6],
        [36, -38],
        [58, -46],
        [100, -42],
        [120, -34],
        [120, -4],
      ],
      o.jacket,
      0.18,
      720,
    ),
    ...box(36, -40, 10, 30, o.collar),
    // Head on the pillow.
    ...facet(
      [
        [6, -12],
        [4, -28],
        [14, -40],
        [28, -40],
        [36, -30],
        [36, -12],
        [24, -4],
      ],
      o.skin,
      0.15,
      730,
    ),
  ];
  if (o.hat === 'beanie' || o.hat === undefined) {
    t.push(
      ...facet(
        [
          [2, -26],
          [6, -38],
          [16, -44],
          [26, -42],
          [24, -32],
          [10, -24],
        ],
        hc,
        0.12,
        740,
      ),
    );
  }
  // Arm folded toward the face.
  t.push(
    ...limb([62, -32], [56, -12], 8, 7, shade(o.jacket, 0.9), 750),
    ...limb([56, -12], [36, -14], 7, 6, shade(o.jacket, 0.9), 756),
    ...facet(
      [
        [28, -20],
        [38, -20],
        [38, -9],
        [28, -9],
      ],
      o.glove,
      0.05,
      762,
    ),
  );
  if (blanket) {
    t.push(
      ...facet(
        [
          [66, -46],
          [104, -46],
          [146, -42],
          [176, -32],
          [200, -20],
          [206, -2],
          [66, 0],
        ],
        blanket,
        0.2,
        770,
      ),
      ...box(62, -48, 12, 48, shade(blanket, 1.15)),
    );
  }
  return t;
}

/* ---------------------------------------------------------------- vehicles */

/** Rescue helicopter, centred on the cabin. */
export const HELI: Tri[] = [
  ...facet(
    [
      [-30, -2],
      [-18, -14],
      [14, -14],
      [26, -4],
      [24, 8],
      [-26, 8],
    ],
    '#c9372f',
    0.15,
    900,
  ),
  ...facet(
    [
      [8, -12],
      [20, -12],
      [24, -3],
      [10, -3],
    ],
    '#8fb6c9',
    0.05,
    910,
  ),
  ...box(24, -6, 40, 5, '#a92c25'),
  ...box(60, -14, 5, 14, '#a92c25'),
  ...box(-46, -20, 92, 3, '#3b3f47'),
  ...box(-2, -18, 4, 5, '#3b3f47'),
  ...box(-22, 12, 44, 3, '#3b3f47'),
  ...box(-16, 8, 3, 5, '#3b3f47'),
  ...box(12, 8, 3, 5, '#3b3f47'),
];

/** Army truck, rear at x = 0, wheels on y = 0. */
export const TRUCK: Tri[] = [
  ...box(0, -34, 70, 26, '#56603e'),
  ...facet(
    [
      [0, -40],
      [70, -40],
      [66, -34],
      [4, -34],
    ],
    '#4a5236',
    0.05,
    920,
  ),
  ...box(72, -30, 34, 22, '#4f5939'),
  ...facet(
    [
      [80, -30],
      [100, -30],
      [104, -20],
      [80, -20],
    ],
    '#8fb6c9',
    0.05,
    930,
  ),
  ...[14, 52, 90].flatMap((x) =>
    facet(
      [
        [x - 8, -8],
        [x, -14],
        [x + 8, -8],
        [x + 8, 0],
        [x, 4],
        [x - 8, 0],
      ],
      '#26282d',
      0.1,
      940 + x,
    ),
  ),
];
