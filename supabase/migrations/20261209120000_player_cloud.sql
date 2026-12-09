-- SHELTER: optional cloud backup for registered players.
-- Every row belongs to one auth user; Row Level Security limits each user to their own rows.
-- The client only ever uses the publishable (anon) key: never the service-role key.

-- Profiles ----------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Players read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

-- A profile for every new account.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Saves: one row per survival session --------------------------------------------------------

create table public.player_saves (
  -- The session UUID generated on the device.
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- {"format": "shelter-cloud-save", "summary": {...}, "save": "<engine save JSON>"}
  save_data jsonb not null,
  -- The device's version counter: only goes up (see the trigger below).
  version integer not null check (version > 0),
  -- Last local update on the device that wrote it.
  updated_at timestamptz not null,
  device_id uuid not null,
  scenario_id text,
  status text,
  created_at timestamptz not null default now(),
  constraint player_saves_size check (pg_column_size(save_data) < 2097152)
);

create index player_saves_user_id_idx on public.player_saves (user_id);

alter table public.player_saves enable row level security;

create policy "Players read their own saves" on public.player_saves
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Players add their own saves" on public.player_saves
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Players update their own saves" on public.player_saves
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Players delete their own saves" on public.player_saves
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Older data never replaces newer data, whatever a client sends; rows never change hands.
create function public.player_saves_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.user_id <> old.user_id then
    raise exception 'A save cannot change its id or owner';
  end if;
  if new.version <= old.version then
    raise exception 'Save version % is not newer than %', new.version, old.version
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger player_saves_guard
  before update on public.player_saves
  for each row execute function public.player_saves_guard();

-- Statistics: one row per player -------------------------------------------------------------

create table public.player_statistics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  statistics jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.player_statistics enable row level security;

create policy "Players read their own statistics" on public.player_statistics
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Players add their own statistics" on public.player_statistics
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Players update their own statistics" on public.player_statistics
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Account deletion ---------------------------------------------------------------------------

-- Deletes the calling user's account; profiles, saves and statistics go with it (on delete
-- cascade). Runs as the owner because users cannot delete from auth.users themselves.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
