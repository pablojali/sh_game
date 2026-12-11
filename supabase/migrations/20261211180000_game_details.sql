-- SHELTER: how each game is played, for the Studio's Analysis page. Each game (still known only
-- by the random id its device gave it) now also carries a small summary of play: the survivor
-- chosen, the equipment bought, the trips outside and, if it ended in death, the cause.

alter table public.analytics_games add column details jsonb;

drop function public.track_game(uuid, text, text, integer, integer);

-- A game started, still running (heartbeat), or ended. A finished game keeps its outcome; time
-- played and the day reached only grow. Older game versions send no details.
create function public.track_game(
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
  insert into public.analytics_games as g
    (id, scenario_id, status, day, played_seconds, ended_at, details)
  values (
    p_id,
    p_scenario,
    p_status,
    least(greatest(coalesce(p_day, 1), 0), 10000),
    least(greatest(coalesce(p_played_seconds, 0), 0), 100000000),
    case when p_status = 'running' then null else now() end,
    v_details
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
    end;
end;
$$;

revoke all on function public.track_game(uuid, text, text, integer, integer, jsonb) from public;
grant execute on function public.track_game(uuid, text, text, integer, integer, jsonb)
  to anon, authenticated;

-- The summary so far, plus how games are played and the latest games one by one.
alter function public.studio_analytics() rename to studio_analytics_totals;
revoke all on function public.studio_analytics_totals() from public, anon, authenticated;

create function public.studio_analytics()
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
    'recentGames', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'scenarioId', scenario_id,
        'startedAt', started_at,
        'lastSeenAt', last_seen_at,
        'status', status,
        'live', status = 'running' and last_seen_at > now() - interval '5 minutes',
        'day', day,
        'playedSeconds', played_seconds,
        'details', details
      ) order by started_at desc)
      from (
        select * from public.analytics_games order by started_at desc limit 100
      ) recent
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.studio_analytics() from public, anon, authenticated;
grant execute on function public.studio_analytics() to service_role;
