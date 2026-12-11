-- SHELTER: retention and play time for the Studio's Analysis page.
-- Still no id of any kind: a visit now also says how many days ago this browser's first visit
-- was (counted on the device), whether it is the browser's first visit of the day, and whether
-- it is the first time the browser comes back on a later day. That is enough to count, per
-- day of first visit, how many came back after 1, 7 or 30 days.

alter table public.analytics_visits
  add column age_days integer check (age_days between 0 and 10000),
  add column new_day boolean not null default false,
  add column comeback boolean not null default false;

drop function public.track_visit(boolean);

-- A visit (once per browser session). Older game versions send only p_first.
create function public.track_visit(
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
  insert into public.analytics_visits (first_visit, age_days, new_day, comeback)
  values (
    coalesce(p_first, false),
    case when p_age between 0 and 10000 then p_age end,
    coalesce(p_new_day, false),
    coalesce(p_comeback, false) and coalesce(p_age, 0) >= 1
  );
$$;

revoke all on function public.track_visit(boolean, integer, boolean, boolean) from public;
grant execute on function public.track_visit(boolean, integer, boolean, boolean)
  to anon, authenticated;

-- The summary, now with retention and play time. Days are UTC days.
create or replace function public.studio_analytics()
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
  visits as (
    select v.*,
      (v.created_at at time zone 'UTC')::date as on_day,
      (v.created_at at time zone 'UTC')::date - v.age_days as cohort
    from public.analytics_visits v
  ),
  today as (select (now() at time zone 'UTC')::date as d),
  days as (
    select g::date as day
    from today, generate_series(today.d - 13, today.d, interval '1 day') as g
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
          count(*) filter (where first_visit and created_at > now() - interval '7 days'),
        'returning7d',
          count(*) filter (where new_day and age_days >= 1
                           and created_at > now() - interval '7 days')
      )
      from visits
    ),
    'retention', (
      -- Per measure: the new players whose first visit was long enough ago to count, and how
      -- many of them came back (exactly N days later, or on any later day at all).
      select jsonb_build_object(
        'cameBack', jsonb_build_object(
          'base', count(*) filter (where first_visit and age_days = 0 and cohort <= t.d - 1),
          'back', count(*) filter (where comeback and cohort <= t.d - 1)
        ),
        'day1', jsonb_build_object(
          'base', count(*) filter (where first_visit and age_days = 0 and cohort <= t.d - 1),
          'back', count(*) filter (where new_day and age_days = 1)
        ),
        'day7', jsonb_build_object(
          'base', count(*) filter (where first_visit and age_days = 0 and cohort <= t.d - 7),
          'back', count(*) filter (where new_day and age_days = 7)
        ),
        'day30', jsonb_build_object(
          'base', count(*) filter (where first_visit and age_days = 0 and cohort <= t.d - 30),
          'back', count(*) filter (where new_day and age_days = 30)
        )
      )
      from visits, today t
    ),
    'play', (
      -- Active play time per game (taps, clicks or keys in the last minutes, page on screen).
      select jsonb_build_object(
        'totalMinutes', round((coalesce(sum(played_seconds), 0) / 60.0)::numeric, 1),
        'avgMinutes', round((avg(played_seconds) / 60.0)::numeric, 1),
        'medianMinutes',
          round((percentile_cont(0.5) within group (order by played_seconds) / 60.0)::numeric, 1),
        'perPlayerMinutes', round((coalesce(sum(played_seconds), 0) / 60.0 / nullif(
          (select count(*) from public.analytics_visits where first_visit), 0))::numeric, 1),
        'buckets', jsonb_build_array(
          jsonb_build_object('label', 'Under 5 min',
            'games', count(*) filter (where played_seconds < 300)),
          jsonb_build_object('label', '5–15 min',
            'games', count(*) filter (where played_seconds >= 300 and played_seconds < 900)),
          jsonb_build_object('label', '15–30 min',
            'games', count(*) filter (where played_seconds >= 900 and played_seconds < 1800)),
          jsonb_build_object('label', '30–60 min',
            'games', count(*) filter (where played_seconds >= 1800 and played_seconds < 3600)),
          jsonb_build_object('label', '1 h or more',
            'games', count(*) filter (where played_seconds >= 3600))
        )
      )
      from games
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
        'visits', (select count(*) from visits v where v.on_day = days.day),
        'newVisitors', (select count(*) from visits v where v.on_day = days.day and v.first_visit),
        'returning', (select count(*) from visits v
                      where v.on_day = days.day and v.new_day and v.age_days >= 1),
        'games', (select count(*) from public.analytics_games g
                  where (g.started_at at time zone 'UTC')::date = days.day)
      ) order by days.day)
      from days
    )
  );
$$;

revoke all on function public.studio_analytics() from public, anon, authenticated;
grant execute on function public.studio_analytics() to service_role;
