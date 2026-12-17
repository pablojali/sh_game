# Supabase (optional cloud backup)

The game works without it. These steps turn on accounts and cloud backup; see
[`docs/PERSISTENCE.md`](../docs/PERSISTENCE.md) for how it works.

1. Create a Supabase project for SHELTER (a separate one: not shared with other apps).
2. Apply the migrations in `migrations/` (SQL editor, or `supabase db push` with the CLI).
3. Authentication → Providers: keep **Email** on. With **Confirm email** on, players confirm their
   address, then sign in; their games join the account at that first sign-in.
4. Authentication → URL configuration: set the site URL to the game's address, and add
   `https://play-sheltersurvival.deuxdrapeaux.eu/**` to the **Redirect URLs** (password-reset
   links come back to `/account?reset=1`; the Android app sends them to that web address too).
   Authentication → Emails → SMTP: a sender (Resend) so the reset emails are not rate-limited.
   Authentication → Emails → **Reset Password**: paste [`templates/reset-password.html`](templates/reset-password.html)
   (English and Spanish), subject `Shelter Survival: choose a new password / elige una contraseña nueva`.
5. In the Cloudflare Pages project of the **public game** (`sh-game`), add two build variables
   (Production, and Preview if wanted), then redeploy:
   - `VITE_SUPABASE_URL`: the project URL (`https://<ref>.supabase.co`);
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: the **publishable** (anon) key.

   Both end up in the browser by design; Row Level Security protects the data. **Never** put the
   service-role (secret) key in the game or in these variables.

Without these variables the game shows "Cloud backup is not available in this version" and never
contacts Supabase.

## Play statistics (Studio → Analysis)

`migrations/*_play_analytics.sql` adds two tables that players can only write through the
`track_visit` and `track_game` functions (anonymous: no account, device or address), and
`studio_analytics()`, which only the service role can call. The private studio site reads it
server side with a **secret key**: in the `sh-studio` Cloudflare project add `SUPABASE_URL` and
`SUPABASE_SECRET_KEY` (type Secret; Supabase → Project Settings → API Keys → Create new secret
key). Never add the secret key to the public game. `*_play_retention.sql` adds what retention
needs to the visits (days since the browser's first visit, first visit of the day, first
comeback) and play-time figures to the summary. `*_game_details.sql` keeps each game's profile of
play (survivor, equipment, trips, cause of death) and adds the choices, trips and the latest 100
games to the summary.
