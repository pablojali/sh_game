/**
 * Where the studio build lives: under `/shelter/` of the hub at studio.deuxdrapeaux.eu (Vite's
 * `base` for `build:studio`, see vite.config.ts). The hub strips the prefix before it asks the
 * studio site and sends it along in `x-forwarded-prefix`.
 */
export const STUDIO_BASE = '/shelter/';

/** Plain path segments only: the prefix is written into the login page. */
const SAFE_PREFIX = /^(\/[A-Za-z0-9_-]+)+$/;

/**
 * The prefix the hub says it serves this site under (`/shelter`), or null when the request did
 * not come through the hub (or the header is not a plain path).
 */
export function forwardedPrefix(request: Request): string | null {
  const value = request.headers.get('x-forwarded-prefix')?.trim().replace(/\/+$/, '') ?? '';
  return SAFE_PREFIX.test(value) ? value : null;
}

/** For a path under the base (`/shelter/x`), the path inside it (`/x`); otherwise null. */
export function insideBase(pathname: string): string | null {
  const bare = STUDIO_BASE.slice(0, -1);
  if (pathname === bare) return '/';
  return pathname.startsWith(STUDIO_BASE) ? pathname.slice(bare.length) : null;
}
