-- SHELTER: anonymous play statistics for the Studio's Analysis page.
-- Nothing personal is stored: no account, no device or player id, no IP address. A visit is one
-- row per browser session; a game is identified only by the random id the device gave it.
-- Players write through the two functions below (the tables accept nothing directly); only the
-- service role (the private studio site, server side) can read the summary.

create table public.analytics_visits (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- First visit from this browser (a flag kept on the device; no id leaves it).
  first_visit boolean not null default false
);

create index analytics_visits_created_at_idx on public.analytics_visits (created_at);

create table public.analytics_games (
  -- The random session id generated on the device for this game.
  id uuid primary key,
  scenario_id text not null check (scenario_id ~ '^[a-z0-9-]{1,40}$'),
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- running | rescued | deceased | survived | abandoned
  status text not null default 'running'
    check (status in ('running', 'rescued', 'deceased', 'survived', 'abandoned')),
  ended_at timestamptz,
  -- Survival day reached (1-based) and real time spent playing it, in seconds.
  day integer not null default 1 check (day between 0 and 10000),
  played_seconds integer not null default 0 check (played_seconds between 0 and 100000000)
);

create index analytics_games_started_at_idx on public.analytics_games (started_at);
create index analytics_games_status_idx on public.analytics_games (status, last_seen_at);

alter table public.analytics_visits enable row level security;
alter table public.analytics_games enable row level security;
-- No policies: neither anon nor authenticated users can read or write the tables directly.

-- A visit (once per browser session).
create function public.track_visit(p_first boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.analytics_visits (first_visit) values (coalesce(p_first, false));
$$;

-- A game started, still running (heartbeat), or ended. A finished game keeps its outcome; time
-- played and the day reached only grow.
create function public.track_game(
  p_id uuid,
  p_scenario text,
  p_status text,
  p_day integer,
  p_played_seconds integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('running', 'rescued', 'deceased', 'survived', 'abandoned') then
    raise exception 'unknown status';
  end if;
  insert into public.analytics_games as g
    (id, scenario_id, status, day, played_seconds, ended_at)
  values (
    p_id,
    p_scenario,
    p_status,
    least(greatest(coalesce(p_day, 1), 0), 10000),
    least(greatest(coalesce(p_played_seconds, 0), 0), 100000000),
    case when p_status = 'running' then null else now() end
  )
  on conflict (id) do update set
    last_seen_at = now(),
    status = case when g.status = 'running' then excluded.status else g.status end,
    ended_at = case when g.status = 'running' then excluded.ended_at else g.ended_at end,
    day = greatest(g.day, excluded.day),
    played_seconds = greatest(g.played_seconds, excluded.played_seconds);
end;
$$;

revoke all on function public.track_visit(boolean) from public;
revoke all on function public.track_game(uuid, text, text, integer, integer) from public;
grant execute on function public.track_visit(boolean) to anon, authenticated;
grant execute on function public.track_game(uuid, text, text, integer, integer)
  to anon, authenticated;

-- The Analysis page: totals, games playing now, and per scenario the outcomes and average
-- length. Service role only (the studio site's server function).
create function public.studio_analytics()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with games as (
    select g.*,
      g.status = 'running' and g.last_seen_at > now() - interval '5 minutes' as live
    from public.analytics_games g
  ),
  days as (
    select d::date as day
    from generate_series(current_date - 13, current_date, interval '1 day') as d
  )
  select jsonb_build_object(
    'generatedAt', now(),
    'visits', (
      select jsonb_build_object(
        'total', count(*),
        'last24h', count(*) filter (where created_at > now() - interval '24 hours'),
        'last7d', count(*) filter (where created_at > now() - interval '7 days'),
        'firstVisits', count(*) filter (where first_visit),
        'firstVisits7d',
          count(*) filter (where first_visit and created_at > now() - interval '7 days')
      )
      from public.analytics_visits
    ),
    'games', (
      select jsonb_build_object(
        'total', count(*),
        'last24h', count(*) filter (where started_at > now() - interval '24 hours'),
        'last7d', count(*) filter (where started_at > now() - interval '7 days'),
        'playingNow', count(*) filter (where live),
        'unfinished', count(*) filter (where status = 'running' and not live)
      )
      from games
    ),
    'scenarios', coalesce((
      select jsonb_agg(s order by s->>'scenarioId')
      from (
        select jsonb_build_object(
          'scenarioId', scenario_id,
          'games', count(*),
          'playingNow', count(*) filter (where live),
          'unfinished', count(*) filter (where status = 'running' and not live),
          'rescued', count(*) filter (where status = 'rescued'),
          'deceased', count(*) filter (where status = 'deceased'),
          'survived', count(*) filter (where status = 'survived'),
          'abandoned', count(*) filter (where status = 'abandoned'),
          'avgPlayedMinutes',
            round((avg(played_seconds) filter (where status <> 'running') / 60.0)::numeric, 1),
          'avgPlayedMinutesAll', round((avg(played_seconds) / 60.0)::numeric, 1),
          'avgDays', round((avg(day) filter (where status <> 'running'))::numeric, 1)
        ) as s
        from games
        group by scenario_id
      ) per
    ), '[]'::jsonb),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', days.day,
        'visits', (select count(*) from public.analytics_visits v
                   where v.created_at >= days.day and v.created_at < days.day + 1),
        'games', (select count(*) from public.analytics_games g
                  where g.started_at >= days.day and g.started_at < days.day + 1)
      ) order by days.day)
      from days
    )
  );
$$;

revoke all on function public.studio_analytics() from public, anon, authenticated;
grant execute on function public.studio_analytics() to service_role;
