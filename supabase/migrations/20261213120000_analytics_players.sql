-- SHELTER: who plays, for the Studio's Analysis page, and players left out of the statistics.
--
-- A game or visit sent while the player is signed in now carries their account (auth.uid());
-- one sent signed out stays anonymous, as before. A device that signs in also links its earlier
-- anonymous games to the account (analytics_claim_games). Accounts in analytics_excluded_users
-- (the studio's own players, for instance) are left out of every figure: the tables are renamed
-- *_all and the old names become views without them, so every summary function filters them.
-- A device signed in to an excluded account stops sending anything (analytics_excluded).

create table public.analytics_excluded_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.analytics_excluded_users enable row level security;
-- No policies: only the security definer functions below and the service role use it.

alter table public.analytics_games rename to analytics_games_all;
alter table public.analytics_visits rename to analytics_visits_all;

alter table public.analytics_games_all
  add column user_id uuid references auth.users (id) on delete set null;
alter table public.analytics_visits_all
  add column user_id uuid references auth.users (id) on delete set null;

create index analytics_games_all_user_id_idx on public.analytics_games_all (user_id);
create index analytics_visits_all_user_id_idx on public.analytics_visits_all (user_id);

-- What the statistics count: everything but the excluded players.
create view public.analytics_games with (security_invoker = true) as
  select g.* from public.analytics_games_all g
  where g.user_id is null
     or not exists (select 1 from public.analytics_excluded_users x where x.user_id = g.user_id);

create view public.analytics_visits with (security_invoker = true) as
  select v.* from public.analytics_visits_all v
  where v.user_id is null
     or not exists (select 1 from public.analytics_excluded_users x where x.user_id = v.user_id);

revoke all on public.analytics_games, public.analytics_visits from public, anon, authenticated;
revoke all on public.analytics_excluded_users from public, anon, authenticated;

-- A visit (once per browser session), with the account if signed in.
create or replace function public.track_visit(
  p_first boolean,
  p_age integer default null,
  p_new_day boolean default false,
  p_comeback boolean default false
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.analytics_visits_all (first_visit, age_days, new_day, comeback, user_id)
  values (
    coalesce(p_first, false),
    case when p_age between 0 and 10000 then p_age end,
    coalesce(p_new_day, false),
    coalesce(p_comeback, false) and coalesce(p_age, 0) >= 1,
    auth.uid()
  );
$$;

-- A game started, still running (heartbeat), or ended; with the account if signed in (once
-- linked, a game stays linked).
create or replace function public.track_game(
  p_id uuid,
  p_scenario text,
  p_status text,
  p_day integer,
  p_played_seconds integer,
  p_details jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_details jsonb := case
    when jsonb_typeof(p_details) = 'object' and octet_length(p_details::text) <= 4000
    then p_details
  end;
begin
  if p_status not in ('running', 'rescued', 'deceased', 'survived', 'abandoned') then
    raise exception 'unknown status';
  end if;
  insert into public.analytics_games_all as g
    (id, scenario_id, status, day, played_seconds, ended_at, details, user_id)
  values (
    p_id,
    p_scenario,
    p_status,
    least(greatest(coalesce(p_day, 1), 0), 10000),
    least(greatest(coalesce(p_played_seconds, 0), 0), 100000000),
    case when p_status = 'running' then null else now() end,
    v_details,
    auth.uid()
  )
  on conflict (id) do update set
    last_seen_at = now(),
    status = case when g.status = 'running' then excluded.status else g.status end,
    ended_at = case when g.status = 'running' then excluded.ended_at else g.ended_at end,
    day = greatest(g.day, excluded.day),
    played_seconds = greatest(g.played_seconds, excluded.played_seconds),
    details = case
      when g.status = 'running' or g.details is null then coalesce(excluded.details, g.details)
      else g.details
    end,
    user_id = coalesce(g.user_id, excluded.user_id);
end;
$$;

-- A signed-in device links its earlier anonymous games (by the ids it gave them) to the account.
create function public.analytics_claim_games(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.analytics_games_all
  set user_id = auth.uid()
  where auth.uid() is not null
    and user_id is null
    and id = any (p_ids[1:200]);
$$;

-- Whether the signed-in player is left out of the statistics (their device then sends nothing).
create function public.analytics_excluded()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.analytics_excluded_users where user_id = auth.uid()
  );
$$;

revoke all on function public.analytics_claim_games(uuid[]) from public, anon;
revoke all on function public.analytics_excluded() from public, anon;
grant execute on function public.analytics_claim_games(uuid[]) to authenticated;
grant execute on function public.analytics_excluded() to authenticated;

-- The studio leaves a player out of the statistics (or back in), by email. Service role only.
create function public.studio_exclude_player(p_email text, p_excluded boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    return jsonb_build_object('ok', false, 'error', 'No account with that email.');
  end if;
  if p_excluded then
    insert into public.analytics_excluded_users (user_id) values (v_user)
    on conflict (user_id) do nothing;
  else
    delete from public.analytics_excluded_users where user_id = v_user;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.studio_exclude_player(text, boolean)
  from public, anon, authenticated;
grant execute on function public.studio_exclude_player(text, boolean) to service_role;

-- The summary: as before (over the views, so without the excluded players), plus who played
-- each of the latest games, how many games are signed in or anonymous, and who is left out.
create or replace function public.studio_analytics()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with games as (
    select * from public.analytics_games where details is not null
  )
  select public.studio_analytics_totals() || jsonb_build_object(
    'profiles', jsonb_build_object(
      'games', (select count(*) from games),
      'genders', coalesce((
        select jsonb_object_agg(gender, n)
        from (select details->>'gender' as gender, count(*) as n from games group by 1) x
        where gender is not null
      ), '{}'::jsonb),
      'equipment', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'games', n) order by n desc, id)
        from (
          select item as id, count(distinct g.id) as n
          from games g, jsonb_array_elements_text(
            case when jsonb_typeof(g.details->'purchased') = 'array'
                 then g.details->'purchased' else '[]'::jsonb end
          ) as item
          group by item
        ) x
      ), '[]'::jsonb),
      'avgSpent', (select round(avg((details->>'spent')::numeric)) from games
                   where details->>'spent' ~ '^[0-9]+$'),
      'avgBudget', (select round(avg((details->>'budget')::numeric)) from games
                    where details->>'budget' ~ '^[0-9]+$'),
      'avgTrips', (select round(avg((details->>'trips')::numeric), 1) from games
                   where details->>'trips' ~ '^[0-9]+$'),
      'avgVoluntaryTrips', (select round(avg((details->>'voluntaryTrips')::numeric), 1) from games
                            where details->>'voluntaryTrips' ~ '^[0-9]+$'),
      'objectives', coalesce((
        select jsonb_object_agg(key, total)
        from (
          select o.key, sum((o.value)::numeric) as total
          from games g, jsonb_each_text(
            case when jsonb_typeof(g.details->'objectives') = 'object'
                 then g.details->'objectives' else '{}'::jsonb end
          ) as o
          where o.value ~ '^[0-9]+$'
          group by o.key
        ) x
      ), '{}'::jsonb),
      'hours', coalesce((
        select jsonb_object_agg(key, total)
        from (
          select h.key, sum((h.value)::numeric) as total
          from games g, jsonb_each_text(
            case when jsonb_typeof(g.details->'hours') = 'object'
                 then g.details->'hours' else '{}'::jsonb end
          ) as h
          where h.value ~ '^[0-9]+$'
          group by h.key
        ) x
      ), '{}'::jsonb),
      'causes', coalesce((
        select jsonb_agg(jsonb_build_object('cause', cause, 'games', n) order by n desc)
        from (
          select details->>'cause' as cause, count(*) as n
          from games where status = 'deceased' and details->>'cause' is not null
          group by 1
        ) x
      ), '[]'::jsonb)
    ),
    'players', jsonb_build_object(
      'signedInGames', (select count(*) from public.analytics_games where user_id is not null),
      'signedInPlayers',
        (select count(distinct user_id) from public.analytics_games where user_id is not null),
      'anonymousGames', (select count(*) from public.analytics_games where user_id is null),
      'excluded', coalesce((
        select jsonb_agg(jsonb_build_object(
          'email', u.email,
          'since', x.created_at,
          'games', (select count(*) from public.analytics_games_all g where g.user_id = x.user_id)
        ) order by u.email)
        from public.analytics_excluded_users x
        join auth.users u on u.id = x.user_id
      ), '[]'::jsonb)
    ),
    'recentGames', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'scenarioId', r.scenario_id,
        'startedAt', r.started_at,
        'lastSeenAt', r.last_seen_at,
        'status', r.status,
        'live', r.status = 'running' and r.last_seen_at > now() - interval '5 minutes',
        'day', r.day,
        'playedSeconds', r.played_seconds,
        'details', r.details,
        'player', u.email
      ) order by r.started_at desc)
      from (
        select * from public.analytics_games order by started_at desc limit 100
      ) r
      left join auth.users u on u.id = r.user_id
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.studio_analytics() from public, anon, authenticated;
grant execute on function public.studio_analytics() to service_role;
