# Supabase (optional cloud backup)

The game works without it. These steps turn on accounts and cloud backup; see
[`docs/PERSISTENCE.md`](../docs/PERSISTENCE.md) for how it works.

1. Create a Supabase project for SHELTER (a separate one: not shared with other apps).
2. Apply the migrations in `migrations/` (SQL editor, or `supabase db push` with the CLI).
3. Authentication → Providers: keep **Email** on. With **Confirm email** on, players confirm their
   address, then sign in; their games join the account at that first sign-in.
4. Authentication → URL configuration: set the site URL to the game's address.
5. In the Cloudflare Pages project of the **public game** (`sh-game`), add two build variables
   (Production, and Preview if wanted), then redeploy:
   - `VITE_SUPABASE_URL`: the project URL (`https://<ref>.supabase.co`);
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: the **publishable** (anon) key.

   Both end up in the browser by design; Row Level Security protects the data. **Never** put the
   service-role (secret) key in the game or in these variables.

Without these variables the game shows "Cloud backup is not available in this version" and never
contacts Supabase.
