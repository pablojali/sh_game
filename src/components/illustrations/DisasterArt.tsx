import type { ReactNode } from 'react';

/**
 * Original flat illustrations for each disaster scenario (240×150).
 * Palette: graphite silhouettes, muted greys and the amber accent.
 */

const SKYLINE =
  'M0 118h14V92h16v26h8V78h18v40h10V98h14v20h12V70h20v48h10V88h16v30h12V80h18v38h14V94h16v24h10v32H0z';

function Frame({ children, id }: { children: ReactNode; id: string }) {
  return (
    <svg viewBox="0 0 240 150" role="img" aria-label={id} preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e2125" />
          <stop offset="1" stopColor="#121417" />
        </linearGradient>
      </defs>
      <rect width="240" height="150" fill={`url(#sky-${id})`} />
      {children}
    </svg>
  );
}

function Earthquake() {
  return (
    <Frame id="earthquake">
      <g fill="#2a2e33">
        <path d="M18 120V70h22v50z" transform="rotate(-6 29 120)" />
        <path d="M50 120V56h26v64z" transform="rotate(4 63 120)" />
        <path d="M150 120V64h24v56z" transform="rotate(-4 162 120)" />
        <path d="M186 120V82h34v38z" transform="rotate(7 203 120)" />
      </g>
      <g fill="#16181b">
        <rect x="56" y="64" width="5" height="6" transform="rotate(4 63 120)" />
        <rect x="66" y="78" width="5" height="6" transform="rotate(4 63 120)" />
        <rect x="156" y="74" width="5" height="6" transform="rotate(-4 162 120)" />
      </g>
      <path d="M0 120h240v30H0z" fill="#1b1a18" />
      <path
        d="M96 120l10 8-6 6 12 6-4 10M112 120l-4 6 8 4"
        fill="none"
        stroke="#d98a2b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M0 120h96M118 120h122" stroke="#3a3f46" strokeWidth="2" />
      <g stroke="#a8712f" strokeWidth="1.6" fill="none" strokeLinecap="round">
        <path d="M8 60c3-3 3 3 6 0M228 52c3-3 3 3 6 0M120 40c4-4 4 4 8 0s4 4 8 0" />
      </g>
      <g fill="#8a8f96">
        <rect x="84" y="108" width="6" height="5" transform="rotate(20 87 110)" />
        <rect x="136" y="111" width="5" height="4" transform="rotate(-15 138 113)" />
      </g>
    </Frame>
  );
}

function Flood() {
  return (
    <Frame id="flood">
      <path d={SKYLINE} fill="#2a2e33" />
      <g stroke="#3a3f46" strokeWidth="1">
        {[20, 34, 48, 62, 76, 90, 104, 118, 132, 146, 160, 174, 188, 202, 216, 230].map((x) => (
          <path key={x} d={`M${x} 10l-4 14`} />
        ))}
      </g>
      <path d="M0 98c20-6 40 6 60 0s40-6 60 0 40 6 60 0 40-6 60 0v52H0z" fill="#22303a" />
      <path
        d="M0 98c20-6 40 6 60 0s40-6 60 0 40 6 60 0 40-6 60 0"
        fill="none"
        stroke="#8a8f96"
        strokeWidth="2"
      />
      <path
        d="M0 114c20-5 40 5 60 0s40-5 60 0 40 5 60 0 40-5 60 0"
        fill="none"
        stroke="#3a3f46"
        strokeWidth="2"
      />
      <path d="M150 104l14-4 12 4" fill="none" stroke="#d98a2b" strokeWidth="2" />
    </Frame>
  );
}

function Pandemic() {
  const virus = (cx: number, cy: number, r: number, color: string) => (
    <g key={`${cx}-${cy}`} stroke={color} strokeWidth="1.6" fill="none">
      <circle cx={cx} cy={cy} r={r} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const rad = (a * Math.PI) / 180;
        const x1 = cx + Math.cos(rad) * r;
        const y1 = cy + Math.sin(rad) * r;
        const x2 = cx + Math.cos(rad) * (r + 5);
        const y2 = cy + Math.sin(rad) * (r + 5);
        return (
          <g key={a}>
            <path d={`M${x1} ${y1}L${x2} ${y2}`} />
            <circle cx={x2} cy={y2} r="1.4" fill={color} />
          </g>
        );
      })}
    </g>
  );
  return (
    <Frame id="pandemic">
      <path d={SKYLINE} fill="#2a2e33" />
      <path d="M0 118h240v32H0z" fill="#1b1a18" />
      {virus(70, 44, 12, '#d98a2b')}
      {virus(160, 30, 8, '#8a8f96')}
      {virus(200, 62, 6, '#a8712f')}
      {virus(30, 30, 5, '#8a8f96')}
    </Frame>
  );
}

function Nuclear() {
  return (
    <Frame id="nuclear">
      <circle cx="120" cy="96" r="60" fill="#d98a2b" opacity="0.08" />
      <path d="M112 118V70h16v48z" fill="#3a3f46" />
      <path
        d="M88 72c-14 0-18-16-6-22 0-14 18-22 30-14 8-10 28-8 32 6 14 0 18 18 6 24 2 8-8 12-16 8-6 6-22 6-28 0-8 4-18 2-18-2z"
        fill="#3a3f46"
      />
      <path d="M96 60c6-8 18-10 26-4 8-6 20-4 24 4" fill="none" stroke="#d98a2b" strokeWidth="2" />
      <path d="M100 68h40" stroke="#a8712f" strokeWidth="1.5" />
      <path d={SKYLINE} fill="#2a2e33" transform="translate(0 6)" />
      <path d="M0 124h240v26H0z" fill="#1b1a18" />
    </Frame>
  );
}

function Volcano() {
  return (
    <Frame id="volcano">
      <path
        d="M86 36c-10-2-14-14-4-20 2-10 16-14 24-6 8-8 24-6 26 4 12-2 18 12 8 18 2 8-10 12-18 6-8 6-24 6-36-2z"
        fill="#3a3f46"
      />
      <path d="M40 130 104 52h32l64 78z" fill="#2a2e33" />
      <path d="M104 52h32l-6 10h-20z" fill="#d98a2b" />
      <path
        d="M112 62c-2 14-10 24-16 36M126 62c2 12 10 22 18 30"
        fill="none"
        stroke="#d98a2b"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <g fill="#a8712f">
        <circle cx="96" cy="28" r="2" />
        <circle cx="146" cy="22" r="1.6" />
        <circle cx="160" cy="40" r="1.4" />
      </g>
      <path d="M0 130h240v20H0z" fill="#1b1a18" />
    </Frame>
  );
}

const ART = {
  earthquake: Earthquake,
  flood: Flood,
  pandemic: Pandemic,
  nuclear: Nuclear,
  volcano: Volcano,
} as const;

export type DisasterArtId = keyof typeof ART;

export function DisasterArt({ id }: { id: string }) {
  const Art = ART[id as DisasterArtId] ?? Earthquake;
  return <Art />;
}
