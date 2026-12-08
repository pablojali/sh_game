import type { SceneId } from '@/types/story.types';
import type { ReactNode } from 'react';
import styles from './Scene.module.css';

/**
 * Original flat illustrations for the intro and for trips outside (640×280).
 * Palette: graphite silhouettes, muted greys and the amber accent.
 */

const W = 640;
const H = 280;
const GROUND = 222;
/** The sky above this line is drawn but not framed: scenes show the band where things happen. */
const VIEW_TOP = 50;

type Sky = 'dawn' | 'day' | 'dusk' | 'night' | 'fire';
const SKIES: Record<Sky, [string, string]> = {
  dawn: ['#3a2a22', '#a8612b'],
  day: ['#2a2f35', '#4b5158'],
  dusk: ['#1e2125', '#3d3229'],
  night: ['#0f1012', '#1a1c20'],
  fire: ['#1a1412', '#5a2a18'],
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

const SKYLINE =
  'M0 222V150h34v-30h40v102h20V96h46v126h18v-80h36v80h22V82h52v140h16v-66h40v66h24v-98h44v98h20v-58h38v58h26V112h48v110h22v-74h40v74h18V130h36v92z';
const BROKEN =
  'M0 222V170l30-14 10 20 26-40 18 30v56h20l6-60 30-8 8 18 6 50h18l10-36 22 6 6 30h22l4-90 30-20 14 30v80h16l12-44 26 10 6 34h24l8-64 34 4 6 60h20l10-28 24-4 14 32h26l6-80 22-14 20 30v64h22l10-40 28 8 2 32h18l8-50 30 12v38z';

function Ground({ color = '#1b1a18' }: { color?: string }) {
  return <rect y={GROUND} width={W} height={H - GROUND} fill={color} />;
}

function Rubble() {
  return (
    <g fill="#3a3f46">
      <path d="M40 222l20-16 18 6 16-10 22 20z" />
      <path d="M180 222l14-12 24 2 10-8 30 18z" />
      <path d="M430 222l18-14 16 4 20-12 26 22z" />
      <path d="M560 222l12-8 22 0 14 8z" />
      <g fill="#2a2e33">
        <rect x="120" y="214" width="20" height="8" transform="rotate(-12 130 218)" />
        <rect x="350" y="212" width="26" height="7" transform="rotate(8 363 216)" />
        <rect x="520" y="215" width="14" height="7" transform="rotate(20 527 218)" />
      </g>
    </g>
  );
}

function Smoke({ x, h = 120 }: { x: number; h?: number }) {
  return (
    <g fill="#4b5158" opacity="0.35" className={styles.smoke}>
      <circle cx={x} cy={GROUND - h * 0.35} r="18" />
      <circle cx={x + 12} cy={GROUND - h * 0.6} r="24" />
      <circle cx={x - 6} cy={GROUND - h * 0.85} r="30" />
      <circle cx={x + 20} cy={GROUND - h} r="34" />
    </g>
  );
}

type Pose = 'stand' | 'walk' | 'kneel' | 'wave' | 'slump';

/** A survivor; (x, y) is the point between the feet. */
function Person({
  x,
  y = GROUND,
  pose = 'stand',
  pack = false,
  scale = 1,
  color = '#e4e1da',
}: {
  x: number;
  y?: number;
  pose?: Pose;
  pack?: boolean;
  scale?: number;
  color?: string;
}) {
  const legs =
    pose === 'walk'
      ? 'M-5 -34L-12 0M5 -34L12 0'
      : pose === 'kneel' || pose === 'slump'
        ? 'M-4 -22L-14 -2L4 0M4 -22L10 0'
        : 'M-4 -34L-6 0M4 -34L6 0';
  const lift = pose === 'kneel' || pose === 'slump' ? 12 : 0;
  const arms =
    pose === 'wave'
      ? 'M-8 -58L-20 -80M8 -58L18 -40'
      : pose === 'slump'
        ? 'M-8 -56L-12 -34M8 -56L12 -34'
        : 'M-8 -58L-14 -36M8 -58L14 -36';
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g stroke={color} strokeWidth="6" strokeLinecap="round" fill="none">
        <path d={legs} />
        <g transform={`translate(0 ${lift})`}>
          <path d={arms} />
        </g>
      </g>
      <g transform={`translate(0 ${lift})`} fill={color}>
        <rect x="-9" y="-64" width="18" height="32" rx="6" />
        <circle cx={pose === 'slump' ? 4 : 0} cy={pose === 'slump' ? -70 : -74} r="9" />
        {pack && <rect x="-20" y="-62" width="13" height="24" rx="3" fill="#a8712f" />}
      </g>
    </g>
  );
}

function Crates({ x, n, glow = false }: { x: number; n: number; glow?: boolean }) {
  const boxes = [
    [0, 0],
    [26, 0],
    [52, 0],
    [13, -22],
    [39, -22],
    [26, -44],
  ].slice(0, n);
  return (
    <g>
      {glow && (
        <ellipse cx={x + 38} cy={GROUND - 20} rx="80" ry="46" fill="#d98a2b" opacity="0.18" />
      )}
      {boxes.map(([dx = 0, dy = 0], i) => (
        <g key={i} transform={`translate(${x + dx} ${GROUND - 22 + dy})`}>
          <rect width="24" height="22" fill="#8a6a3e" stroke="#5a4226" strokeWidth="2" />
          <path d="M0 11h24M12 0v22" stroke="#5a4226" strokeWidth="2" />
        </g>
      ))}
    </g>
  );
}

function Helicopter({ x, y }: { x: number; y: number }) {
  return (
    <g className={styles.hover}>
      <g transform={`translate(${x} ${y})`}>
        <path d="M-90 -14h180" stroke="#8a8f96" strokeWidth="3" />
        <rect x="-3" y="-14" width="6" height="8" fill="#5a5f66" />
        <path d="M-40 -6h56a22 18 0 0 1 0 36h-56z" fill="#3a3f46" />
        <path d="M-40 6h-60v6h60z" fill="#3a3f46" />
        <path d="M-104 0v18" stroke="#3a3f46" strokeWidth="4" />
        <path d="M8 0h18a14 12 0 0 1 10 14h-28z" fill="#8a8f96" opacity="0.6" />
        <path d="M-30 30v8h50v-8" stroke="#5a5f66" strokeWidth="3" fill="none" />
        <circle cx="30" cy="34" r="3" fill="#c4553f" />
      </g>
    </g>
  );
}

function Hatch({ x, open }: { x: number; open: boolean }) {
  return (
    <g>
      <rect x={x - 26} y={GROUND - 8} width="52" height="8" fill="#5a5f66" />
      {open ? (
        <rect
          x={x - 26}
          y={GROUND - 52}
          width="6"
          height="46"
          fill="#8a8f96"
          transform={`rotate(-14 ${x - 23} ${GROUND - 6})`}
        />
      ) : (
        <rect x={x - 26} y={GROUND - 14} width="52" height="6" fill="#8a8f96" />
      )}
    </g>
  );
}

function Dawn() {
  return (
    <Frame id="dawn" sky="dawn">
      <circle cx="470" cy="190" r="46" fill="#eb9a38" opacity="0.85" />
      <path d={SKYLINE} fill="#1e2125" />
      <g fill="#d98a2b" opacity="0.7">
        {[
          [56, 140],
          [160, 120],
          [262, 110],
          [276, 140],
          [420, 150],
          [530, 140],
        ].map(([x = 0, y = 0]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="6" height="8" />
        ))}
      </g>
      <Ground color="#16181b" />
      <g stroke="#1e2125" strokeWidth="2" fill="none">
        <path d="M80 60c6-6 10 0 16-4M98 52c6-6 10 0 16-4M520 70c6-6 10 0 16-4" />
      </g>
    </Frame>
  );
}

function Quake() {
  return (
    <Frame id="quake" sky="fire">
      <g fill="#24272b" className={styles.shake}>
        <path d="M30 222V120h60v102z" transform="rotate(-8 60 222)" />
        <path d="M120 222V80h70v142z" transform="rotate(5 155 222)" />
        <path d="M250 222V100h56v122z" transform="rotate(-3 278 222)" />
        <path d="M380 222V70h64v152z" transform="rotate(9 412 222)" />
        <path d="M500 222V110h80v112z" transform="rotate(-6 540 222)" />
      </g>
      <Smoke x={210} h={150} />
      <Smoke x={470} h={130} />
      <Ground />
      <path
        d="M300 222l20 14-12 10 26 12-8 22M336 222l-8 10 18 8"
        fill="none"
        stroke="#d98a2b"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M0 222h300M344 222h296" stroke="#3a3f46" strokeWidth="3" />
      <g fill="#8a8f96" className={styles.fall}>
        <rect x="160" y="150" width="12" height="9" transform="rotate(20 166 154)" />
        <rect x="420" y="130" width="10" height="8" transform="rotate(-15 425 134)" />
        <rect x="290" y="170" width="8" height="7" />
      </g>
    </Frame>
  );
}

function Ruins() {
  return (
    <Frame id="ruins" sky="dusk">
      <path d={BROKEN} fill="#24272b" />
      <Smoke x={120} h={170} />
      <Smoke x={380} h={190} />
      <Smoke x={560} h={140} />
      <ellipse cx="380" cy="214" rx="60" ry="14" fill="#c4553f" opacity="0.35" />
      <Ground />
      <Rubble />
    </Frame>
  );
}

function HatchScene() {
  return (
    <Frame id="hatch" sky="dusk">
      <path d={BROKEN} fill="#24272b" opacity="0.8" />
      <Smoke x={500} h={150} />
      <rect y={GROUND} width={W} height={H - GROUND} fill="#2a2620" />
      <Rubble />
      <Hatch x={320} open />
      <rect x="300" y={GROUND} width="40" height={H - GROUND} fill="#0f1012" />
      <rect x="300" y={GROUND} width="40" height={H - GROUND} fill="#d98a2b" opacity="0.25" />
      <g stroke="#8a8f96" strokeWidth="3">
        <path d={`M306 ${GROUND}v58M334 ${GROUND}v58`} />
        {[12, 26, 40, 54].map((d) => (
          <path key={d} d={`M306 ${GROUND + d}h28`} />
        ))}
      </g>
      <Person x={320} y={GROUND + 30} scale={0.75} pack />
    </Frame>
  );
}

/** The end of the wait: soldiers at the open hatch, a truck waiting, the survivor climbing out. */
function ExtractionScene() {
  return (
    <Frame id="extraction" sky="dawn">
      <path d={BROKEN} fill="#24272b" opacity="0.7" />
      <rect y={GROUND} width={W} height={H - GROUND} fill="#2a2620" />
      <Rubble />
      <g transform={`translate(70 ${GROUND})`}>
        <rect x="0" y="-58" width="120" height="44" rx="4" fill="#4a5640" />
        <rect x="120" y="-40" width="48" height="26" rx="4" fill="#5a6b4e" />
        <rect x="128" y="-36" width="18" height="12" fill="#a8b5a0" opacity="0.5" />
        <circle cx="30" cy="-12" r="12" fill="#1b1c1e" />
        <circle cx="140" cy="-12" r="12" fill="#1b1c1e" />
        <circle cx="166" cy="-30" r="3" fill="#eb9a38" className={styles.blink} />
      </g>
      <Hatch x={360} open />
      <rect x="340" y={GROUND} width="40" height={H - GROUND} fill="#0f1012" />
      <rect x="340" y={GROUND} width="40" height={H - GROUND} fill="#d98a2b" opacity="0.3" />
      <Person x={360} y={GROUND + 18} scale={0.75} pack pose="wave" />
      <Person x={410} pose="wave" color="#5a6b4e" />
      <Person x={460} color="#5a6b4e" />
    </Frame>
  );
}

function RadioScene() {
  return (
    <Frame id="radio" sky="night">
      <rect x="0" y="0" width={W} height={H} fill="#16181b" />
      <path d="M200 0h240l60 150H140z" fill="#d98a2b" opacity="0.08" />
      <circle cx="320" cy="20" r="8" fill="#eb9a38" />
      <rect x="180" y="190" width="280" height="10" fill="#3a3f46" />
      <path d="M200 200v50M440 200v50" stroke="#3a3f46" strokeWidth="6" />
      <rect x="270" y="150" width="100" height="40" rx="4" fill="#5a5f66" />
      <circle cx="292" cy="170" r="10" fill="#2a2e33" />
      <rect x="312" y="160" width="46" height="8" fill="#2a2e33" />
      <circle cx="350" cy="180" r="3" fill="#7f9a74" className={styles.blink} />
      <path d="M350 150l20-40" stroke="#8a8f96" strokeWidth="3" />
      <g
        fill="none"
        stroke="#d98a2b"
        strokeWidth="3"
        strokeLinecap="round"
        className={styles.waves}
      >
        <path d="M388 120c10 8 10 22 0 30" />
        <path d="M402 110c16 14 16 36 0 50" />
        <path d="M416 100c22 20 22 50 0 70" />
      </g>
      <rect y="250" width={W} height="30" fill="#1e2125" />
    </Frame>
  );
}

function Outside({ id, children, sky = 'day' }: { id: SceneId; children: ReactNode; sky?: Sky }) {
  return (
    <Frame id={id} sky={sky}>
      <path d={BROKEN} fill="#33373d" />
      <Smoke x={90} h={130} />
      <Ground color="#25231f" />
      <Rubble />
      {children}
    </Frame>
  );
}

const SCENES: Record<SceneId, () => ReactNode> = {
  dawn: Dawn,
  quake: Quake,
  ruins: Ruins,
  hatch: HatchScene,
  extraction: ExtractionScene,
  radio: RadioScene,
  outside: () => (
    <Outside id="outside">
      <Hatch x={140} open />
      <Person x={300} pose="walk" pack />
    </Outside>
  ),
  cache: () => (
    <Outside id="cache">
      <Crates x={330} n={6} glow />
      <Person x={260} pose="wave" pack />
    </Outside>
  ),
  supplies: () => (
    <Outside id="supplies">
      <Crates x={350} n={3} />
      <Person x={290} pose="stand" pack />
    </Outside>
  ),
  scraps: () => (
    <Outside id="scraps">
      <Crates x={350} n={1} />
      <Person x={300} pose="stand" pack />
    </Outside>
  ),
  nothing: () => (
    <Outside id="nothing" sky="dusk">
      <Person x={320} pose="slump" pack />
    </Outside>
  ),
  injured: () => (
    <Outside id="injured" sky="dusk">
      <Person x={320} pose="kneel" pack />
      <circle cx="334" cy={GROUND - 12} r="6" fill="#c4553f" />
      <g fill="#8a8f96" className={styles.fall}>
        <rect x="350" y="120" width="14" height="10" transform="rotate(20 357 125)" />
        <rect x="300" y="100" width="10" height="8" />
      </g>
    </Outside>
  ),
  rescued: () => (
    <Outside id="rescued">
      <path d="M380 110L300 222h160z" fill="#e4e1da" opacity="0.08" />
      <Helicopter x={380} y={80} />
      <Person x={250} pose="wave" pack />
      <Person x={420} color="#5a6b4e" />
      <Person x={460} color="#5a6b4e" />
    </Outside>
  ),
  killed: () => (
    <Frame id="killed" sky="night">
      <path d={BROKEN} fill="#1e2125" />
      <Ground color="#141414" />
      <Rubble />
      <rect x="306" y={GROUND - 14} width="20" height="14" rx="3" fill="#6b4f2a" />
    </Frame>
  ),
};

export function Scene({ id }: { id: SceneId }) {
  const Draw = SCENES[id];
  return <Draw />;
}
