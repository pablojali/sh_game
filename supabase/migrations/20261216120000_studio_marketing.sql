-- Studio → Marketing: one report over the marketing site's data (the wishlist, its events and the
-- marketing_daily view, created by the marketing site). Server side only: the studio calls it
-- with the secret key, so only service_role may run it. Staging (pages.dev) is left out, as in
-- marketing_daily. plpgsql, so that the body is only checked when it runs: those tables are not
-- created by this repository's migrations.

create or replace function public.studio_marketing()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
return (
with ev as (
  select
    e.created_at,
    e.event,
    coalesce(
      nullif(e.context ->> 'utm_source', ''),
      nullif(
        regexp_replace(
          coalesce(e.context ->> 'referrer', e.context ->> 'ref', ''),
          '^[a-z]+://(www\.)?([^/:?#]+).*$', '\2', 'i'),
        ''),
      'direct') as src,
    nullif(e.context ->> 'utm_campaign', '') as campaign,
    nullif(e.context ->> 'utm_medium', '') as medium,
    coalesce(nullif(e.context ->> 'page', ''), '?') as page
  from public.site_events e
  where coalesce(e.context ->> 'host', '') not like '%pages.dev'
    and coalesce(e.context ->> 'origin', '') not like '%pages.dev'
),
wl as (
  select
    w.*,
    coalesce(
      nullif(w.source ->> 'utm_source', ''),
      nullif(
        regexp_replace(
          coalesce(w.source ->> 'referrer', w.source ->> 'ref', ''),
          '^[a-z]+://(www\.)?([^/:?#]+).*$', '\2', 'i'),
        ''),
      'direct') as src
  from public.wishlist w
  where coalesce(w.source ->> 'origin', '') not like '%pages.dev'
)
select jsonb_build_object(
  'generatedAt', now(),
  'totals', jsonb_build_object(
    'pageViews', (select count(*) from ev where event = 'page_view'),
    'pageViews7d', (select count(*) from ev where event = 'page_view' and created_at > now() - interval '7 days'),
    'clicks', (select count(*) from ev where event = 'wishlist_click'),
    'submits', (select count(*) from ev where event = 'wishlist_submit'),
    'signups', (select count(*) from wl),
    'signups7d', (select count(*) from wl where created_at > now() - interval '7 days'),
    'confirmed', (select count(*) from wl where confirmed_at is not null and unsubscribed_at is null),
    'pending', (select count(*) from wl where confirmed_at is null and unsubscribed_at is null),
    'unsubscribed', (select count(*) from wl where unsubscribed_at is not null)
  ),
  'daily', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', m.day,
      'pageViews', m.page_views,
      'clicks', m.wishlist_clicks,
      'submits', m.wishlist_submits,
      'confirmed', m.confirmed,
      'total', m.wishlist_total) order by m.day), '[]'::jsonb)
    from public.marketing_daily m
    where m.day > current_date - 30
  ),
  'sources', (
    select coalesce(jsonb_agg(x order by x.views desc, x.name), '[]'::jsonb) from (
      select
        s.name,
        (select count(*) from ev where ev.src = s.name and event = 'page_view') as views,
        (select count(*) from ev where ev.src = s.name and event = 'wishlist_click') as clicks,
        (select count(*) from wl where wl.src = s.name) as signups,
        (select count(*) from wl where wl.src = s.name and confirmed_at is not null and unsubscribed_at is null) as confirmed
      from (select src as name from ev union select src from wl) s
      limit 50
    ) x
  ),
  'campaigns', (
    select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
      select campaign as name, min(src) as source, min(medium) as medium,
        count(*) filter (where event = 'page_view') as views,
        count(*) filter (where event = 'wishlist_click') as clicks,
        count(*) filter (where event = 'wishlist_submit') as submits
      from ev where campaign is not null
      group by campaign
      limit 50
    ) x
  ),
  'pages', (
    select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
      select page as name,
        count(*) filter (where event = 'page_view') as views,
        count(*) filter (where event = 'wishlist_click') as clicks
      from ev group by page
      limit 50
    ) x
  ),
  'languages', (
    select coalesce(jsonb_agg(x order by x.signups desc), '[]'::jsonb) from (
      select coalesce(lang, '?') as name, count(*) as signups,
        count(*) filter (where confirmed_at is not null and unsubscribed_at is null) as confirmed
      from wl group by coalesce(lang, '?')
    ) x
  ),
  'signups', (
    select coalesce(jsonb_agg(x order by x."createdAt" desc), '[]'::jsonb) from (
      select email, lang, src as source, game,
        created_at as "createdAt", confirmed_at as "confirmedAt",
        unsubscribed_at as "unsubscribedAt", emails_sent as "emailsSent"
      from wl order by created_at desc limit 2000
    ) x
  )
));
end;
$$;

revoke all on function public.studio_marketing() from public, anon, authenticated;
grant execute on function public.studio_marketing() to service_role;
