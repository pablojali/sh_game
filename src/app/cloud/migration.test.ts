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
});
