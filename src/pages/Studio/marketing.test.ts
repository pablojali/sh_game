import { describe, expect, it, vi } from 'vitest';
import { readMarketing } from '../../../studio-server/analytics';
import { signupsCsv, signupStatus, type Signup } from './marketing';

const signup = (over: Partial<Signup>): Signup => ({
  email: 'a@example.com',
  lang: 'es',
  source: 'direct',
  game: 'sheltersurvival',
  createdAt: '2026-12-15T10:00:00Z',
  confirmedAt: null,
  unsubscribedAt: null,
  emailsSent: 0,
  ...over,
});

describe('Studio marketing', () => {
  it('reads the report through studio_marketing with the secret key', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(Response.json({ totals: { pageViews: 1 } })));
    const r = await readMarketing(
      { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_abc' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(r).toEqual({ status: 200, body: { totals: { pageViews: 1 } } });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://x.supabase.co/rest/v1/rpc/studio_marketing',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('asks for setup without a secret key', async () => {
    const fetchImpl = vi.fn();
    const r = await readMarketing({ SUPABASE_URL: 'https://x.supabase.co' }, fetchImpl);
    expect(r.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('tells confirmed, waiting and unsubscribed apart', () => {
    expect(signupStatus(signup({}))).toBe('pending');
    expect(signupStatus(signup({ confirmedAt: '2026-12-15T11:00:00Z' }))).toBe('confirmed');
    expect(
      signupStatus(
        signup({ confirmedAt: '2026-12-15T11:00:00Z', unsubscribedAt: '2026-12-16T09:00:00Z' }),
      ),
    ).toBe('unsubscribed');
  });

  it('exports CSV, filtered, with spreadsheet formulas defused', () => {
    const list = [
      signup({ email: 'ok@example.com', confirmedAt: '2026-12-15T11:00:00Z' }),
      signup({ email: '=cmd@example.com', source: 'a,b' }),
    ];
    const all = signupsCsv(list).trim().split('\n');
    expect(all[0]).toBe('email,status,lang,source,signed_up,confirmed,unsubscribed');
    expect(all).toHaveLength(3);
    expect(all[2]).toMatch(/^'=cmd@example\.com,pending,es,"a,b",/);
    const confirmed = signupsCsv(list, 'confirmed').trim().split('\n');
    expect(confirmed).toHaveLength(2);
    expect(confirmed[1]).toMatch(/^ok@example\.com,confirmed,/);
  });
});
