import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/locales';

/** A star with its point up, centred on (cx, cy). */
function star(cx: number, cy: number, r: number, rotate = 0): string {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? r : r * 0.38;
    const a = ((i * 36 + rotate - 90) * Math.PI) / 180;
    return `${(cx + radius * Math.cos(a)).toFixed(2)},${(cy + radius * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

/** Each language's flag, drawn at 3:2 (no emoji: Windows shows those as letters). */
const FLAGS: Record<Locale, ReactNode> = {
  en: (
    <>
      <rect width="30" height="20" fill="#012169" />
      <path d="M0,0 L30,20 M30,0 L0,20" stroke="#fff" strokeWidth="4" />
      <path d="M0,0 L30,20 M30,0 L0,20" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M15,0 V20 M0,10 H30" stroke="#fff" strokeWidth="6" />
      <path d="M15,0 V20 M0,10 H30" stroke="#C8102E" strokeWidth="3.4" />
    </>
  ),
  es: (
    <>
      <rect width="30" height="20" fill="#AA151B" />
      <rect y="5" width="30" height="10" fill="#F1BF00" />
    </>
  ),
  de: (
    <>
      <rect width="30" height="20" fill="#FFCE00" />
      <rect width="30" height="13.33" fill="#DD0000" />
      <rect width="30" height="6.67" fill="#000" />
    </>
  ),
  fr: (
    <>
      <rect width="30" height="20" fill="#ED2939" />
      <rect width="20" height="20" fill="#fff" />
      <rect width="10" height="20" fill="#002395" />
    </>
  ),
  pt: (
    <>
      <rect width="30" height="20" fill="#009C3B" />
      <path d="M15,2.2 L27.4,10 L15,17.8 L2.6,10 Z" fill="#FFDF00" />
      <circle cx="15" cy="10" r="4.6" fill="#002776" />
      <path d="M10.6,9.1 Q15,7.6 19.4,10.6" stroke="#fff" strokeWidth="0.8" fill="none" />
    </>
  ),
  zh: (
    <>
      <rect width="30" height="20" fill="#EE1C25" />
      <polygon points={star(5, 5, 3)} fill="#FFFF00" />
      <polygon points={star(10, 2, 1, 23)} fill="#FFFF00" />
      <polygon points={star(12, 4, 1, 45)} fill="#FFFF00" />
      <polygon points={star(12, 7, 1, 70)} fill="#FFFF00" />
      <polygon points={star(10, 9, 1, 20)} fill="#FFFF00" />
    </>
  ),
  ja: (
    <>
      <rect width="30" height="20" fill="#fff" />
      <circle cx="15" cy="10" r="6" fill="#BC002D" />
    </>
  ),
};

export function Flag({ locale, size = 22 }: { locale: Locale; size?: number }) {
  return (
    <svg
      width={size}
      height={(size * 2) / 3}
      viewBox="0 0 30 20"
      aria-hidden="true"
      style={{ display: 'block', borderRadius: 2, boxShadow: '0 0 0 1px rgba(0,0,0,0.35)' }}
    >
      {FLAGS[locale]}
    </svg>
  );
}
