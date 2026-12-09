import { useSyncExternalStore } from 'react';

/** True while the media query matches; follows rotation and resizes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !('matchMedia' in window)) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () =>
      typeof window !== 'undefined' && 'matchMedia' in window && window.matchMedia(query).matches,
    () => false,
  );
}

/** Phones held sideways: the compact game layout. */
export const PHONE_LANDSCAPE = '(max-height: 520px) and (orientation: landscape)';
