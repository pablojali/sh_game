/**
 * The Studio's Analysis page reads the anonymous play statistics through this, server side
 * only: the studio site's function (or the dev server) calls the `studio_analytics` database
 * function with a Supabase **secret** key. That key lives only in the studio site's secrets (or
 * a local, git-ignored .env file): never in the game, never in the browser.
 */

export interface AnalyticsEnv {
  /** The project URL (https://<ref>.supabase.co); VITE_SUPABASE_URL is used when absent. */
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  /** A secret key (sb_secret_…) or the legacy service_role key. */
  SUPABASE_SECRET_KEY?: string;
}

export const ANALYTICS_SETUP =
  'Analysis is not set up: add SUPABASE_SECRET_KEY (a Supabase secret key) and SUPABASE_URL to the studio site.';

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');

/** A key as pasted, without spaces, line breaks, invisible characters or quotes of any kind. */
const cleanKey = (v: string | undefined) =>
  (v ?? '')
    .replace(/[\s\u200B-\u200D\u2060\uFEFF"'“”‘’]/g, '')
    .replace(/^SUPABASE_SECRET_KEY=/, '');

/** Why a pasted key cannot be the secret key, or null when it looks right. */
export function keyProblem(key: string): string | null {
  if (key.startsWith('sb_publishable_'))
    return 'SUPABASE_SECRET_KEY holds the publishable key; it needs a secret key (sb_secret_…).';
  if (!/^[\x21-\x7e]+$/.test(key))
    return 'SUPABASE_SECRET_KEY has characters a key cannot have; paste it again, copied with the copy button.';
  if (!key.startsWith('sb_secret_') && !key.startsWith('eyJ'))
    return `SUPABASE_SECRET_KEY should start with sb_secret_ (it starts with ${key.slice(0, 6)}…).`;
  return null;
}

/**
 * The project's API base URL from whatever was pasted: the API URL itself (with or without a
 * trailing path), the dashboard link (supabase.com/dashboard/project/<ref>…) or a bare ref.
 */
export function projectUrl(raw: string): string | null {
  const v = raw.trim();
  const dashboard = /supabase\.com\/dashboard\/project\/([a-z0-9]{20})/i.exec(v);
  if (dashboard) return `https://${(dashboard[1] ?? '').toLowerCase()}.supabase.co`;
  if (/^[a-z0-9]{20}$/i.test(v)) return `https://${v.toLowerCase()}.supabase.co`;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!u.hostname.includes('.')) return null;
    return `https://${u.host}`;
  } catch {
    return null;
  }
}

/** Calls a studio-only database function with the secret key. */
async function callStudioRpc(
  env: AnalyticsEnv,
  fn: string,
  args: object,
  fetchImpl: typeof fetch,
): Promise<{ status: number; body: object }> {
  const raw = clean(env.SUPABASE_URL) || clean(env.VITE_SUPABASE_URL);
  const key = cleanKey(env.SUPABASE_SECRET_KEY);
  if (!raw || !key) return { status: 503, body: { error: ANALYTICS_SETUP, setup: true } };
  const problem = keyProblem(key);
  if (problem) return { status: 503, body: { error: problem, setup: true } };
  const url = projectUrl(raw);
  if (!url)
    return {
      status: 503,
      body: {
        error: 'SUPABASE_URL is not a project URL (https://<ref>.supabase.co).',
        setup: true,
      },
    };
  const headers: Record<string, string> = { 'content-type': 'application/json', apikey: key };
  // Legacy service_role keys are JWTs and go in Authorization too; new secret keys do not.
  if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`;
  try {
    const res = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
    });
    const text = await res.text().catch(() => '');
    let body: object | null = null;
    try {
      body = JSON.parse(text) as object;
    } catch {
      body = null;
    }
    if (!res.ok) {
      const msg =
        body && 'message' in body
          ? String((body as { message: unknown }).message)
          : text
              .replace(/<[^>]*>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 160);
      return {
        status: 502,
        body: {
          error: `${new URL(url).host} answered ${String(res.status)}${msg ? `: ${msg}` : ''}`,
        },
      };
    }
    return { status: 200, body: body ?? {} };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return {
      status: 502,
      body: { error: `Could not reach Supabase at ${new URL(url).host}: ${why}` },
    };
  }
}

export function readAnalytics(
  env: AnalyticsEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: number; body: object }> {
  return callStudioRpc(env, 'studio_analytics', {}, fetchImpl);
}

/**
 * Leaves a player's account out of the statistics (or puts it back), by its email: the studio's
 * own games should not count. The body is `{ email, excluded }`.
 */
export async function excludePlayer(
  env: AnalyticsEnv,
  input: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: number; body: object }> {
  const { email, excluded } = (input ?? {}) as { email?: unknown; excluded?: unknown };
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email.trim()) || email.length > 320)
    return { status: 400, body: { error: 'Write the email of a player account.' } };
  if (typeof excluded !== 'boolean') return { status: 400, body: { error: 'Bad request.' } };
  const res = await callStudioRpc(
    env,
    'studio_exclude_player',
    { p_email: email.trim(), p_excluded: excluded },
    fetchImpl,
  );
  if (res.status !== 200) return res;
  const { ok, error } = res.body as { ok?: unknown; error?: unknown };
  return ok === true
    ? { status: 200, body: { ok: true } }
    : { status: 404, body: { error: typeof error === 'string' ? error : 'Not found.' } };
}

/** Studio → Marketing: the marketing site's wishlist and visits (`studio_marketing`). */
export function readMarketing(
  env: AnalyticsEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: number; body: object }> {
  return callStudioRpc(env, 'studio_marketing', {}, fetchImpl);
}
