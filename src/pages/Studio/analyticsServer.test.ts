import { describe, expect, it, vi } from 'vitest';
import { readAnalytics } from '../../../studio-server/analytics';

describe('Studio analytics reader', () => {
  it('asks for setup without a secret key, and never calls out', async () => {
    const fetchImpl = vi.fn();
    const r = await readAnalytics({ SUPABASE_URL: 'https://x.supabase.co' }, fetchImpl);
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ setup: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('calls the database function with the secret key, server side', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(Response.json({ visits: { total: 3 } })));
    const r = await readAnalytics(
      { VITE_SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SECRET_KEY: ' "sb_secret_abc" ' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(r).toEqual({ status: 200, body: { visits: { total: 3 } } });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://x.supabase.co/rest/v1/rpc/studio_analytics',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: 'sb_secret_abc' },
      }),
    );
  });

  it('reports what Supabase said when it refuses', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(Response.json({ message: 'permission denied' }, { status: 401 })),
    );
    const r = await readAnalytics(
      { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'eyJabc' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(r.status).toBe(502);
    expect(JSON.stringify(r.body)).toMatch(/401: permission denied/);
  });

  it('accepts the dashboard link or a bare ref as the project URL', async () => {
    const { projectUrl } = await import('../../../studio-server/analytics');
    const ref = 'abcdefghijklmnopqrst';
    expect(projectUrl(`https://supabase.com/dashboard/project/${ref}/settings/api`)).toBe(
      `https://${ref}.supabase.co`,
    );
    expect(projectUrl(ref)).toBe(`https://${ref}.supabase.co`);
    expect(projectUrl(`${ref}.supabase.co/rest/v1/`)).toBe(`https://${ref}.supabase.co`);
    expect(projectUrl('nonsense')).toBeNull();
  });

  it('says why when Supabase cannot be reached', async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new Error('getaddrinfo ENOTFOUND')));
    const r = await readAnalytics(
      { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_abc' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(r.status).toBe(502);
    expect(JSON.stringify(r.body)).toMatch(/x\.supabase\.co: getaddrinfo ENOTFOUND/);
  });
});

describe('Analysis helpers', () => {
  it('formats minutes and sums outcomes over scenarios', async () => {
    const { minutes, totals } = await import('./analytics');
    expect(minutes(null)).toBe('–');
    expect(minutes(12.4)).toBe('12 min');
    expect(minutes(65)).toBe('1 h 05 min');
    const row = {
      scenarioId: 'earthquake',
      games: 4,
      playingNow: 1,
      unfinished: 0,
      rescued: 1,
      deceased: 1,
      survived: 1,
      abandoned: 0,
      avgPlayedMinutes: 30,
      avgPlayedMinutesAll: 25,
      avgDays: 20,
    };
    expect(totals([row, { ...row, scenarioId: 'tsunami' }])).toMatchObject({
      games: 8,
      rescued: 2,
      deceased: 2,
    });
  });

  it('cleans invisible characters from the key and names a wrong key', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(Response.json({})));
    const ok = await readAnalytics(
      { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: '\u200Bsb_secret_abc\n”' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(ok.status).toBe(200);
    const pub = await readAnalytics(
      { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_publishable_abc' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(pub.status).toBe(503);
    expect(JSON.stringify(pub.body)).toMatch(/publishable/);
  });
});
