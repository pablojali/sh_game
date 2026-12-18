-- SHELTER: what each account has bought. One purchase, "full_game", unlocks every paid disaster.
-- Players can only read their own rows. Rows are written only by the server: the Paddle webhook
-- (web) and the Google Play check (Android), Supabase Edge Functions running with the service
-- role. The game never writes here, so a client cannot grant itself a purchase.

create table public.entitlements (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product text not null check (product in ('full_game')),
  -- Where it was paid: Paddle (web) or Google Play (Android).
  source text not null check (source in ('paddle', 'google_play', 'grant')),
  -- The store's id of the payment (Paddle transaction id, Play purchase token): one row each.
  external_id text not null check (char_length(external_id) between 1 and 512),
  -- Refunded or charged back: no longer unlocks anything.
  revoked_at timestamptz,
  unique (source, external_id)
);

create index entitlements_user_idx on public.entitlements (user_id);

alter table public.entitlements enable row level security;
create policy "Players read their own purchases" on public.entitlements
  for select to authenticated using ((select auth.uid()) = user_id);
-- No insert, update or delete policies: only the service role writes.
