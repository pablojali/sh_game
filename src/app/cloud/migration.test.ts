/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Runs the Supabase migrations on a real Postgres (PGlite, in-process) with a minimal stand-in
 * for Supabase's auth schema and roles, and checks Row Level Security and the save guards.
 */
const dir = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url));
const migrations = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(dir + f, 'utf8'));

const SUPABASE_STANDIN = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;
// Supabase grants table privileges to these roles by default; RLS is what restricts them.
const SUPABASE_GRANTS = `
  grant usage on schema public to anon, authenticated;
  grant all on all tables in schema public to anon, authenticated;
`;

const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SESSION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const DEVICE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

let db: PGlite;

/** Runs `sql` as a signed-in user (or anonymously with null), like a request with their JWT. */
async function as<T>(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`);
  try {
    return await db.query<T>(sql, params);
  } finally {
    await db.exec('reset role');
  }
}

const insertSave = (user: string, version: number, id = SESSION) =>
  as(
    user,
    `insert into public.player_saves (id, user_id, save_data, version, updated_at, device_id)
     values ($1, $2, '{"format":"shelter-cloud-save","save":"{}"}', $3, now(), $4)`,
    [id, user, version, DEVICE],
  );

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STANDIN);
  for (const m of migrations) await db.exec(m);
  await db.exec(SUPABASE_GRANTS);
  await db.query(`insert into auth.users (id, email) values ($1, 'a@x'), ($2, 'b@x')`, [
    ALICE,
    BOB,
  ]);
});

describe('Supabase migration', () => {
  it('creates a profile for every new account', async () => {
    const { rows } = await as<{ id: string }>(ALICE, 'select id from public.profiles');
    expect(rows).toEqual([{ id: ALICE }]);
  });

  it('lets players write and read only their own saves', async () => {
    await insertSave(ALICE, 1);
    expect((await as(ALICE, 'select id from public.player_saves')).rows).toHaveLength(1);
    expect((await as(BOB, 'select id from public.player_saves')).rows).toHaveLength(0);
    expect((await as(null, 'select id from public.player_saves')).rows).toHaveLength(0);
    // Bob cannot write a save in Alice's name, nor touch hers.
    await expect(
      as(
        BOB,
        `insert into public.player_saves (id, user_id, save_data, version, updated_at, device_id)
         values ('ffffffff-ffff-4fff-8fff-ffffffffffff', $1, '{}', 1, now(), $2)`,
        [ALICE, DEVICE],
      ),
    ).rejects.toThrow(/row-level security/);
    const updated = await as(BOB, `update public.player_saves set version = 9 where id = $1`, [
      SESSION,
    ]);
    expect(updated.affectedRows).toBe(0);
    const deleted = await as(BOB, `delete from public.player_saves where id = $1`, [SESSION]);
    expect(deleted.affectedRows).toBe(0);
  });

  it('only accepts newer versions (compare-and-set on the version the device saw)', async () => {
    const cas = (expected: number, next: number) =>
      as(
        ALICE,
        `update public.player_saves set version = $2, updated_at = now()
         where id = $1 and version = $3 returning id`,
        [SESSION, next, expected],
      );
    expect((await cas(1, 2)).rows).toHaveLength(1);
    // A device that still thinks the cloud holds version 1 changes nothing: a conflict.
    expect((await cas(1, 3)).rows).toHaveLength(0);
    // Going backwards is refused outright, whatever the client sends.
    await expect(cas(2, 2)).rejects.toThrow(/not newer/);
    await expect(
      as(ALICE, `update public.player_saves set version = 1 where id = $1`, [SESSION]),
    ).rejects.toThrow(/not newer/);
  });

  it('keeps one statistics row per player, private to them', async () => {
    const upsert = (user: string, games: number) =>
      as(
        user,
        `insert into public.player_statistics (user_id, statistics) values ($1, $2)
         on conflict (user_id) do update set statistics = excluded.statistics`,
        [user, JSON.stringify({ gamesStarted: games })],
      );
    await upsert(ALICE, 1);
    await upsert(ALICE, 2);
    await upsert(BOB, 5);
    const { rows } = await as<{ statistics: { gamesStarted: number } }>(
      ALICE,
      'select statistics from public.player_statistics',
    );
    expect(rows).toEqual([{ statistics: { gamesStarted: 2 } }]);
  });

  it('deletes the account and all its cloud data, and nothing of anyone else', async () => {
    await expect(as(null, 'select public.delete_my_account()')).rejects.toThrow(
      /permission denied/,
    );
    await insertSave(BOB, 1, '12121212-1212-4121-8121-121212121212');
    await as(ALICE, 'select public.delete_my_account()');
    const left = await db.query<{ n: number }>(
      `select (select count(*) from auth.users where id = $1)::int
            + (select count(*) from public.profiles where id = $1)::int
            + (select count(*) from public.player_saves where user_id = $1)::int
            + (select count(*) from public.player_statistics where user_id = $1)::int as n`,
      [ALICE],
    );
    expect(left.rows[0]?.n).toBe(0);
    expect((await as(BOB, 'select id from public.player_saves')).rows).toHaveLength(1);
  });

  it('collects anonymous play statistics that only the studio can read', async () => {
    const GAME = '99999999-9999-4999-8999-999999999999';
    await as(null, 'select public.track_visit(true)');
    await as(null, 'select public.track_visit(false)');
    const track = (status: string, day: number, seconds: number) =>
      as(null, 'select public.track_game($1, $2, $3, $4, $5)', [
        GAME,
        'earthquake',
        status,
        day,
        seconds,
      ]);
    await track('running', 1, 0);
    await track('running', 12, 600);
    await track('deceased', 20, 900);
    // A finished game keeps its outcome; time and day only grow.
    await track('running', 3, 100);
    // Players can neither read the tables nor write them directly, nor read the summary.
    expect((await as(null, 'select * from public.analytics_games')).rows).toHaveLength(0);
    expect((await as(ALICE, 'select * from public.analytics_visits')).rows).toHaveLength(0);
    await expect(
      as(null, `insert into public.analytics_visits (first_visit) values (true)`),
    ).rejects.toThrow(/row-level security/);
    await expect(as(null, 'select public.studio_analytics()')).rejects.toThrow(/permission denied/);
    await expect(
      as(null, "select public.track_game($1, 'earthquake', 'won', 1, 1)", [GAME]),
    ).rejects.toThrow(/unknown status/);

    await db.exec('set role service_role');
    try {
      const { rows } = await db.query<{ r: Record<string, unknown> }>(
        'select public.studio_analytics() as r',
      );
      const r = rows[0]?.r as {
        visits: { total: number; firstVisits: number };
        games: { total: number; playingNow: number };
        scenarios: Record<string, unknown>[];
        daily: unknown[];
      };
      expect(r.visits).toMatchObject({ total: 2, firstVisits: 1 });
      expect(r.games).toMatchObject({ total: 1, playingNow: 0 });
      expect(r.scenarios).toEqual([
        expect.objectContaining({
          scenarioId: 'earthquake',
          games: 1,
          deceased: 1,
          avgPlayedMinutes: 15,
          avgDays: 20,
        }),
      ]);
      expect(r.daily).toHaveLength(14);
    } finally {
      await db.exec('reset role');
    }
  });

  it('measures how many new players come back, without any id', async () => {
    // Visits as the game sends them, backdated: three new players 8 days ago; two come back the
    // next day, one of them again 7 days after the first visit.
    const visit = (daysAgo: number, first: boolean, age: number, newDay: boolean, back: boolean) =>
      db.query(
        `insert into public.analytics_visits (created_at, first_visit, age_days, new_day, comeback)
         values (now() - make_interval(days => $1), $2, $3, $4, $5)`,
        [daysAgo, first, age, newDay, back],
      );
    for (let i = 0; i < 3; i++) await visit(8, true, 0, true, false);
    await visit(7, false, 1, true, true);
    await visit(7, false, 1, true, true);
    await visit(7, false, 1, false, false); // Same day again: not counted twice.
    await visit(1, false, 7, true, false);
    // An older game version: just the flag.
    await as(null, 'select public.track_visit(false)');
    await as(null, 'select public.track_visit(true, 0, true, false)');

    await db.exec('set role service_role');
    try {
      const { rows } = await db.query<{ r: Record<string, unknown> }>(
        'select public.studio_analytics() as r',
      );
      const r = rows[0]?.r as {
        retention: Record<string, { base: number; back: number }>;
        play: { buckets: { label: string; games: number }[] };
        daily: { returning: number }[];
      };
      expect(r.retention.cameBack).toEqual({ base: 3, back: 2 });
      expect(r.retention.day1).toEqual({ base: 3, back: 2 });
      expect(r.retention.day7).toEqual({ base: 3, back: 1 });
      expect(r.retention.day30).toEqual({ base: 0, back: 0 });
      expect(r.play.buckets).toHaveLength(5);
      expect(r.daily.reduce((n, d) => n + d.returning, 0)).toBe(3);
    } finally {
      await db.exec('reset role');
    }
  });

  it('keeps how each game is played, and sums it for the studio', async () => {
    const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const details = (gender: string, purchased: string[], extra: object = {}) =>
      JSON.stringify({
        gender,
        purchased,
        spent: 9000,
        budget: 12000,
        trips: 2,
        voluntaryTrips: 1,
        objectives: { signals: 1 },
        hours: { '4': 1 },
        signals: 1,
        medicalUses: 0,
        health: 50,
        cause: null,
        ...extra,
      });
    const track = (id: string, status: string, d: string | null) =>
      as(null, 'select public.track_game($1, $2, $3, $4, $5, $6::jsonb)', [
        id,
        'earthquake',
        status,
        5,
        60,
        d,
      ]);
    await track(A, 'running', details('female', ['waterTank', 'solarPanels']));
    await track(
      A,
      'deceased',
      details('female', ['waterTank', 'solarPanels'], { cause: 'thirst' }),
    );
    await track(B, 'running', details('male', ['waterTank']));
    // Too big, or not an object: ignored, the game is still counted.
    await track(B, 'running', JSON.stringify({ gender: 'x'.repeat(5000) }));
    await track(B, 'running', '[1]');
    // An older game version: five arguments.
    await as(null, "select public.track_game($1, 'earthquake', 'running', 1, 0)", [
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    ]);

    await db.exec('set role service_role');
    try {
      const { rows } = await db.query<{ r: Record<string, unknown> }>(
        'select public.studio_analytics() as r',
      );
      const r = rows[0]?.r as {
        visits: unknown;
        profiles: {
          games: number;
          genders: Record<string, number>;
          equipment: { id: string; games: number }[];
          objectives: Record<string, number>;
          causes: { cause: string; games: number }[];
          avgTrips: number;
        };
        recentGames: { id: string; details: { gender: string } | null }[];
      };
      expect(r.visits).toBeDefined();
      expect(r.profiles.games).toBe(2);
      expect(r.profiles.genders).toEqual({ female: 1, male: 1 });
      expect(r.profiles.equipment).toEqual([
        { id: 'waterTank', games: 2 },
        { id: 'solarPanels', games: 1 },
      ]);
      expect(r.profiles.objectives).toEqual({ signals: 2 });
      expect(r.profiles.causes).toEqual([{ cause: 'thirst', games: 1 }]);
      expect(r.profiles.avgTrips).toBe(2);
      expect(r.recentGames.find((g) => g.id === B)?.details?.gender).toBe('male');
    } finally {
      await db.exec('reset role');
    }
  });

  it('keeps purchases that only the server writes and each player reads', async () => {
    const CARL = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    await db.query(`insert into auth.users (id, email) values ($1, 'c@x')`, [CARL]);
    const grant = `insert into public.entitlements (user_id, product, source, external_id)
                   values ($1, 'full_game', 'paddle', 'txn_1')`;
    await expect(as(CARL, grant, [CARL])).rejects.toThrow(/row-level security/);
    // The service role (the webhook) bypasses RLS.
    await db.query(grant, [CARL]);
    await expect(db.query(grant, [CARL])).rejects.toThrow(/duplicate key/);
    expect((await as(CARL, 'select product from public.entitlements')).rows).toEqual([
      { product: 'full_game' },
    ]);
    expect((await as(BOB, 'select product from public.entitlements')).rows).toEqual([]);
    expect((await as(null, 'select product from public.entitlements')).rows).toEqual([]);
    await expect(
      as(CARL, 'update public.entitlements set revoked_at = null returning id'),
    ).resolves.toMatchObject({ rows: [] });
  });
});
