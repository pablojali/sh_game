import type { ReactNode } from 'react';

/**
 * Original line-icon set (24×24, stroke = currentColor). Purely presentational.
 */
const ICONS = {
  solar: (
    <>
      <path d="M3 17 6 7h14l-3 10z" />
      <path d="M4.5 12h14M10 7l-1.5 10M15 7l-1.5 10" />
      <path d="M11 17v4M7 21h9" />
    </>
  ),
  battery: (
    <>
      <rect x="3" y="7" width="16" height="11" rx="1.5" />
      <path d="M19 10.5h2v4h-2" />
      <path d="m12 9-3 4h4l-3 4" />
    </>
  ),
  tank: (
    <>
      <ellipse cx="12" cy="5.5" rx="7" ry="2.5" />
      <path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13" />
      <path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
    </>
  ),
  rain: (
    <>
      <path d="M7 14a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 6.5a3.75 3.75 0 0 1 .5 7.5z" />
      <path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3" />
    </>
  ),
  radio: (
    <>
      <rect x="3" y="9" width="18" height="12" rx="2" />
      <path d="M7 9 17 3" />
      <circle cx="15" cy="15" r="3" />
      <path d="M6 13h3M6 16h3M6 19h3" />
    </>
  ),
  hatch: (
    <>
      <path d="M4 20h16" />
      <path d="M6 20V10a6 6 0 0 1 12 0v10" />
      <path d="M12 14v6M9 4.5 7.5 2.5M15 4.5l1.5-2" />
    </>
  ),
  filter: (
    <>
      <path d="M4 4h16l-6 7v5l-4 2v-7z" />
      <path d="M17.5 15.5c1 1.3 1.5 2.2 1.5 3a1.5 1.5 0 0 1-3 0c0-.8.5-1.7 1.5-3z" />
    </>
  ),
  fan: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="1.5" />
      <path d="M12 10.5c-1-3 0-5.5 2.5-5.5 1.5 2-.5 4.5-2.5 5.5zM13.3 12.8c3.1.6 4.8 2.7 3.6 4.9-2.5.3-3.7-2.6-3.6-4.9zM10.7 12.8c-2.1 2.4-4.8 2.8-6 .7.9-2.4 4-2.2 6-.7z" />
    </>
  ),
  insulation: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M3 9c3 0 3 2 6 2s3-2 6-2 3 2 6 2M3 15c3 0 3 2 6 2s3-2 6-2 3 2 6 2" />
    </>
  ),
  generator: (
    <>
      <rect x="3" y="9" width="15" height="10" rx="1" />
      <path d="M6 19v2M15 19v2M18 12h3V4" />
      <path d="m11 11-2 3h3l-2 3" />
    </>
  ),
  reinforcement: (
    <>
      <path d="M3 21V9l9-6 9 6v12" />
      <path d="M7 21V11M12 21V8M17 21V11M3 14h18" />
    </>
  ),
  medical: (
    <>
      <rect x="3" y="5" width="18" height="15" rx="2" />
      <path d="M9 5V3h6v2M12 9v7M8.5 12.5h7" />
    </>
  ),
  food: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.5" />
      <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" />
      <path d="M5 11h14" />
    </>
  ),
  water: <path d="M12 3c4 5 6 8.5 6 11a6 6 0 0 1-12 0c0-2.5 2-6 6-11z" />,
  rawWater: (
    <>
      <path d="M12 3c4 5 6 8.5 6 11a6 6 0 0 1-12 0c0-2.5 2-6 6-11z" />
      <path d="M9 14h.01M12 17h.01M14 12h.01" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  thermometer: (
    <>
      <path d="M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z" />
      <path d="M12 9v6" />
    </>
  ),
  air: (
    <>
      <path d="M3 8h11a3 3 0 1 0-3-3" />
      <path d="M3 12h15a3 3 0 1 1-3 3" />
      <path d="M3 16h7" />
    </>
  ),
  humidity: (
    <>
      <path d="M12 3c4 5 6 8.5 6 11a6 6 0 0 1-12 0c0-2.5 2-6 6-11z" />
      <path d="m9.5 16.5 5-5M10 12h.01M14 16h.01" />
    </>
  ),
  structure: (
    <>
      <rect x="3" y="4" width="18" height="16" />
      <path d="M3 9h18M3 14h18M9 4v5M15 9v5M9 14v6M15 14v6" />
    </>
  ),
  power: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  health: (
    <path d="M12 20s-8-4.7-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.3 12 20 12 20z" />
  ),
  hunger: (
    <>
      <path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10" />
      <path d="M17 21V3c-2 1-3 4-3 8h3" />
    </>
  ),
  energy: (
    <>
      <rect x="3" y="7" width="16" height="10" rx="1.5" />
      <path d="M19 10.5h2v3h-2M6 10v4M9 10v4M12 10v4" />
    </>
  ),
  fatigue: (
    <>
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
      <path d="M15 4h4l-4 4h4" />
    </>
  ),
  physical: (
    <>
      <path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" />
    </>
  ),
  fuel: (
    <>
      <path d="M5 21V7l3-4h8a2 2 0 0 1 2 2v16z" />
      <path d="M8 3v3M5 7h3M9 12l6 6M15 12l-6 6" />
    </>
  ),
  heating: (
    <path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-1-3 0-6 1-8.5z" />
  ),
  activity: (
    <>
      <circle cx="14" cy="4.5" r="1.8" />
      <path d="m6 21 4-6 3 2 1 4M8 11l3-3 3 1 2 4 3 1M11 8l-1 6" />
    </>
  ),
  sleep: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  wrench: (
    <path d="M14.5 6.5a4 4 0 0 0 5 5L13 18a2.1 2.1 0 0 1-3-3zM14.5 6.5 17 4l3 3-2.5 2.5M4 20l6-5" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  check: <path d="m5 12 5 5 9-10" />,
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  back: <path d="M15 5 8 12l7 7" />,
  book: (
    <>
      <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" />
      <path d="M12 6.5v13M6 8.5c1.5-.1 2.8.1 4 .6M6 11.5c1.5-.1 2.8.1 4 .6M14 9.1c1.2-.5 2.5-.7 4-.6M14 12.1c1.2-.5 2.5-.7 4-.6" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  list: <path d="M5 6h14M5 12h14M5 18h9" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  pencil: (
    <>
      <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z" />
      <path d="M13.5 7l3 3" />
    </>
  ),
  rotate: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M3 12a9 9 0 0 1 3-6.7M21 12a9 9 0 0 1-3 6.7" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string | undefined;
  title?: string | undefined;
}

export function Icon({ name, size = 20, className, title }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {ICONS[name]}
    </svg>
  );
}
