/**
 * Key login for the private studio site (Cloudflare Pages Functions). The key is a secret on the
 * studio Pages project (STUDIO_KEY); entering it sets a signed session cookie. Kept outside
 * `functions/` because every file there becomes a route.
 */

export const COOKIE = 'studio_session';
const SESSION_DAYS = 30;

const encoder = new TextEncoder();

async function hmac(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, encoder.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares without stopping at the first difference, so timing reveals nothing. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  const salt = crypto.getRandomValues(new Uint8Array(16)).join('.');
  const [x, y] = await Promise.all([hmac(salt, a), hmac(salt, b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** A session cookie value: expiry and its signature with the key. */
export async function newSession(key: string, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + SESSION_DAYS * 86400;
  return `${String(exp)}.${await hmac(key, `studio:${String(exp)}`)}`;
}

export async function validSession(
  key: string,
  value: string | undefined,
  now = Date.now(),
): Promise<boolean> {
  if (!value) return false;
  const [exp, sig] = value.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false;
  return sameSecret(sig, await hmac(key, `studio:${exp}`));
}

/** Every value of a cookie: a browser can send two with one name (host-only and Domain). */
export function readCookies(request: Request, name: string): string[] {
  const header = request.headers.get('cookie') ?? '';
  const values: string[] = [];
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) values.push(v.join('='));
  }
  return values;
}

export function readCookie(request: Request, name: string): string | undefined {
  return readCookies(request, name)[0];
}

/** The studios share one sign-in across deuxdrapeaux.eu and its subdomains. */
export const SHARED_DOMAIN = 'deuxdrapeaux.eu';

/** The Domain for the session cookie on this host: the shared one, or none (host-only). */
export function cookieDomain(hostname: string): string | undefined {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === SHARED_DOMAIN || host.endsWith(`.${SHARED_DOMAIN}`) ? SHARED_DOMAIN : undefined;
}

export function sessionCookie(
  value: string,
  maxAge = SESSION_DAYS * 86400,
  domain?: string,
): string {
  const scope = domain ? `; Domain=${domain}` : '';
  return `${COOKIE}=${value}; Path=/${scope}; Max-Age=${String(maxAge)}; HttpOnly; Secure; SameSite=Strict`;
}

/** Sign-out: clears the cookie host-only and, on the shared domain, with Domain too. */
export function clearSessionCookies(hostname: string): string[] {
  const domain = cookieDomain(hostname);
  return [sessionCookie('', 0), ...(domain ? [sessionCookie('', 0, domain)] : [])];
}

/** Whether the request carries a valid session for this key (any of its session cookies). */
export async function signedIn(request: Request, key: string): Promise<boolean> {
  for (const value of readCookies(request, COOKIE)) if (await validSession(key, value)) return true;
  return false;
}

/** Keys shorter than this are refused outright: the site would be too easy to guess into. */
export const MIN_KEY_LENGTH = 24;
