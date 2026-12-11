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

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '');

export async function readAnalytics(
  env: AnalyticsEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: number; body: object }> {
  const url = clean(env.SUPABASE_URL) || clean(env.VITE_SUPABASE_URL);
  const key = clean(env.SUPABASE_SECRET_KEY);
  if (!url || !key) return { status: 503, body: { error: ANALYTICS_SETUP, setup: true } };
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url.replace(/\/+$/, '')))
    return { status: 503, body: { error: 'SUPABASE_URL is not a project URL.', setup: true } };
  const headers: Record<string, string> = { 'content-type': 'application/json', apikey: key };
  // Legacy service_role keys are JWTs and go in Authorization too; new secret keys do not.
  if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`;
  try {
    const res = await fetchImpl(`${url.replace(/\/+$/, '')}/rest/v1/rpc/studio_analytics`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    const body = (await res.json().catch(() => null)) as object | null;
    if (!res.ok)
      return {
        status: 502,
        body: {
          error: `Supabase answered ${String(res.status)}${
            body && 'message' in body ? `: ${String((body as { message: unknown }).message)}` : ''
          }`,
        },
      };
    return { status: 200, body: body ?? {} };
  } catch {
    return { status: 502, body: { error: 'Could not reach Supabase.' } };
  }
}
