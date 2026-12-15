-- SHELTER: player feedback, sent from the "Feedback" button on the title screen.
-- Players write only through submit_feedback (the table accepts nothing directly and nobody can
-- read it from the game); the studio reads it with the service role (Supabase dashboard or the
-- private studio site). The email is optional, for a reply; signed in, the account id is kept.

create table public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 3 and 4000),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  -- The signed-in account, when there is one.
  user_id uuid references auth.users (id) on delete set null,
  -- App version, web or Android, language, screen size, screen the player was on.
  context jsonb not null default '{}'::jsonb check (pg_column_size(context) <= 2000)
);

create index feedback_created_at_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;
-- No policies: neither anon nor authenticated users can read or write the table directly.

create function public.submit_feedback(
  p_kind text,
  p_message text,
  p_email text,
  p_context jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
begin
  if p_kind not in ('bug', 'idea', 'other') then
    raise exception 'unknown kind';
  end if;
  insert into public.feedback (kind, message, email, user_id, context)
  values (
    p_kind,
    btrim(p_message),
    v_email,
    auth.uid(),
    case when jsonb_typeof(p_context) = 'object' then p_context else '{}'::jsonb end
  );
end;
$$;

revoke all on function public.submit_feedback(text, text, text, jsonb) from public;
grant execute on function public.submit_feedback(text, text, text, jsonb) to anon, authenticated;
