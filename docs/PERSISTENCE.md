# Players, saves and sync (offline-first)

SHELTER is **local-first**. Every game is played, saved and resumed on the device, with no
account, no email and no network. A cloud backup is optional: a player who creates an account gets
their games backed up and can continue on another device. The cloud never blocks or changes play.

```
 React UI ──► GameStore ──► SessionSaves ──► PlayerRepository ──► DocumentStore
 (pages)      (playback,    (the game         (player, sessions,   IndexedDB · localStorage
              autosave)     being played)     statistics; atomic)  · memory
                                                     ▲
                                                     │ reads/writes sessions, never deletes
                                              SyncService ──► CloudBackend (Supabase, lazy)
                                              (background,        Auth + Postgres + RLS
                                              connectivity)
 The engine (src/engine) is pure: it never touches storage, the clock or the network.
```

## Modules

| Module                                | Role                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/persistence/documentStore.ts`    | Named key/value stores (`meta`, `sessions`) with atomic transactions. IndexedDB (database `shelter-survival` v2); localStorage or memory when IndexedDB is refused. |
| `app/persistence/PlayerRepository.ts` | The player profile (local UUID), every session, statistics, account links, sync bookkeeping, legacy import. All writes are transactions.                            |
| `app/persistence/gameSaves.ts`        | The game store's view: the session being played and the version it last wrote.                                                                                      |
| `app/persistence/statistics.ts`       | Statistics and achievements, derived from the sessions.                                                                                                             |
| `app/game/GameStore.ts`               | Playback and autosave (every player action, every day, every stop, and every 5 s of play; on hiding the page).                                                      |
| `app/cloud/SyncService.ts`            | Background sync: connectivity, queue, upload, download, conflicts, retries.                                                                                         |
| `app/cloud/supabaseBackend.ts`        | The Supabase client, loaded with a dynamic import only when the player uses an account.                                                                             |
| `app/cloud/testing/fakeCloud.ts`      | An in-memory cloud with the same rules, for tests.                                                                                                                  |
| `supabase/migrations/`                | Tables, Row Level Security, the version guard and account deletion.                                                                                                 |
| `pages/Account/AccountPage.tsx`       | Saved games, cloud backup (sign up, sign in, sync, sign out, delete account), statistics, privacy.                                                                  |

## Local data

- **Player** (`meta/player`): `playerId` (UUID created on first launch), `deviceId`, the linked
  `accountId` (null while anonymous) and the last linked account (to warn before linking another).
- **Session** (`sessions/<uuid>`), one per game: the engine save (`SaveSerializer`, the complete
  simulation state: scenario, day, survivor, shelter, inventory and resources, trips, events,
  decisions, the personal journal with the player's moods and reflections), a summary (scenario, difficulty, status, day, health, trips), the **previous save as
  a backup**, a local `version` (+1 on every save), the `cloudVersion` last confirmed by the cloud,
  a `syncStatus` (`local` · `pending` · `synced` · `error`), `updatedAt`, `deviceId` and, for a copy
  kept after a conflict, `conflictOf`.
- **Current** (`meta/current`): the session being played. **Statistics** (`meta/stats`) are a
  snapshot; the numbers are always derived from the sessions, so they cannot double count.

Safeguards: each save is one transaction (the session and the current pointer together, or
nothing); a save that cannot be read falls back to the backup; a save is never written over a
version the writer did not see (it goes to a copy); finished and abandoned games stay saved; the
browser is asked to keep the storage persistent (`navigator.storage.persist()`).

**Journal in older saves.** `state.journal` is optional (same save schema). A game saved before
the journal existed loads with an empty journal; its first page is written on the next third day
of the calendar and covers the days from loading. A new game always starts with a blank journal.

**Survivor in older saves.** `state.character` (the survivor's gender) is optional too. A game
saved before it existed loads as a man.

**Migration.** Versions before this one kept a single save in IndexedDB `saves/current` (or
localStorage `shelter-survival:current`). It is imported as a session and left where it was. If it
cannot be read yet it is tried again on the next start, and a game already imported (same scenario
and seed) is never imported twice. The import never takes the place of the game being played.

**One copy of the data.** Opening the database upgrades it from v1 to v2. A tab still running an
older version blocks that upgrade: the game waits (and asks the player to close that tab) rather
than falling back to localStorage, which would split the games between two stores. Our own
connections close when a newer version needs to upgrade. Games that 0.3.0 kept in the localStorage
fallback this way are taken into IndexedDB at start (`absorb`: missing games added, newer versions
win, the account link kept).

**Signed in on this browser.** The cloud client keeps its session in localStorage (`shelter-auth`).
When it is there, sync starts even if this copy of the player data was never linked, and links it.

## Accounts

- **Anonymous (default)**: everything above. The Supabase client is not even downloaded.
- **Creating an account or signing in** (an explicit action on the account page): the device's
  anonymous games join the account (`linkAccount`) and are uploaded. Nothing is replaced: the
  local games are the source. With email confirmation on, linking happens at the first sign-in.
- **Another account on the same device**: only anonymous games join it; games of the previous
  account stay with that account (the page warns before creating a different account).
- **Signing out**: the games stay on the device; new games are anonymous.
- **Deleting the account**: `delete_my_account()` deletes the user, and the cascade deletes their
  profile, saves and statistics. The games on the device are kept, anonymous.

## Sync flow

Runs in the background: after a save (debounced 1.5 s), when the network returns, every minute
while signed in, and on demand. One run at a time; failures retry with backoff (5 s … 5 min).
Offline, changes simply stay `pending` in the sessions: that is the queue.

For each of the account's sessions, comparing the local session with the cloud row:

| Local                              | Cloud                                       | Action                                                  |
| ---------------------------------- | ------------------------------------------- | ------------------------------------------------------- |
| no local changes                   | newer version                               | download (validated; the local copy becomes the backup) |
| no local changes                   | missing                                     | upload again                                            |
| changes (`version > cloudVersion`) | still at `cloudVersion`, or missing         | upload with compare-and-set on `cloudVersion`           |
| changes                            | same version and timestamp                  | an earlier upload landed: mark synced                   |
| changes                            | another version (another device changed it) | **conflict: keep both** (below)                         |
| —                                  | a session this device does not have         | download it                                             |

**Uploads are compare-and-set**: the update applies only where the cloud row still has the
version this device last saw. The database also refuses any update that does not increase the
version, so older data never replaces newer data, whatever a client sends.

**Conflicts.** When this device and the cloud both changed a game, the cloud version keeps the
session id and the local version moves to a new session (`conflictOf` = the original), which is
then uploaded too. Both appear in the saved games; nothing is deleted. If the game was on screen,
the player keeps playing their own version. A session synced from the cloud while it is open is
reloaded only when playback is paused; otherwise the next save goes to a copy.

A damaged cloud save is never brought onto the device. A failing sync never touches local data.

## Cloud schema (Supabase)

`supabase/migrations/20261209120000_player_cloud.sql`:

- `profiles (id → auth.users, created_at, updated_at)`, created by a trigger on sign-up.
- `player_saves (id = session UUID, user_id, save_data jsonb, version, updated_at, device_id,
scenario_id, status, created_at)`. `save_data` holds the engine save as a string, byte for byte.
- `player_statistics (id, user_id unique, statistics jsonb, updated_at)`.
- RLS on all three: a user reads and writes only rows with their `user_id`; anonymous requests
  see nothing. A trigger refuses non-increasing versions and owner changes. `delete_my_account()`
  (security definer, authenticated only).

The client uses only the project URL and the **publishable (anon) key**. The service-role key is
never used by the game.

## Play statistics

Separate from saves: counts for the Studio's Analysis page
(`app/analytics/telemetry.ts`, hooked to `SessionSaves` through its `onSaved` callback). A visit
is sent once per browser session (`sessionStorage`), with a first-visit flag, the days since this
browser's first visit, whether it is its first visit of the UTC day and whether it is the first
time it comes back on a later day (all kept in `localStorage`; no id leaves the device, and the
Analysis page turns them into day 1 / 7 / 30 retention). A game is sent by its session id with
scenario, status, day, a profile of play read from the save (`app/analytics/profile.ts`: survivor,
equipment bought, trips by objective and length, signals, medical uses, cause of death) and
active seconds played: a 15 s clock counts while a game is running, the
page is visible and the player tapped, clicked or pressed a key in the last 3 minutes; kept per
game in `localStorage` so a reload does not reset it. Calls go to the `track_visit` / `track_game`
database functions with the publishable key, or with the player's access token when signed in
(read from the cloud client's stored session; an expired one falls back to anonymous), so the
rows carry the account. Signed in, the device also links the games it reported lately to the
account (`analytics_claim_games`) and asks whether the account is left out of the statistics
(`analytics_excluded`, set from Studio → Analysis → Players); if so it stops sending, for good on
that device. Failures are ignored. Off on the dev server, the
studio site, automated browsers, without the Supabase variables, or when the player unticks
_Share play statistics_ (Account → Privacy).

## Ads and connectivity

Ads are separate from the engine (`components/ads`). No ad is shown offline. Until an ad network
is set up, the rewarded video is our own clip (`house`: its text plays for `minMs`, then the
reward); with a real one, the reward is granted only when the ad confirms it (a video played to
the end, or the ad snippet posting `shelter:reward`). Closing early gives nothing, and an ad that
fails or is closed never holds up a trip. The privacy choice for personalised ads is stored on the
device and is not needed to play.

## PWA and Android

- **Web**: `manifest.webmanifest` and a service worker generated at build time
  (`offlineShell` in `vite.config.ts`, template `scripts/sw-template.js`) precache the whole public
  build, so the game installs and starts offline. Navigation: network first (4 s), else the cached
  shell; files: cache first. Supabase, ads and `/api` always go to the network. Not in the studio
  build.
- **Android (Capacitor)**: the same web build runs in the WebView, where IndexedDB is the app's
  private, persistent storage, so the repository works unchanged. A native store (e.g. SQLite)
  can be added as another `DocumentStore` without touching the game. AdMob ids are in
  `data/ads/ads.json` for the native ad integration.

## Tests

- `app/persistence/persistence.test.ts`: atomic transactions on IndexedDB (`fake-indexeddb`),
  localStorage and memory; versions and backups; no overwrite of unseen versions; legacy import;
  reopening the database; account linking; statistics.
- `app/game/GameStore.test.ts`: restore after reload, immediate save of decisions, several games,
  abandoned games kept, damaged save recovery.
- `app/cloud/sync.test.ts`: anonymous play never loads the cloud; sign-up keeps and uploads all
  games; a second device downloads and continues; offline queue; conflicts keep both; older cloud
  data never wins; outages never lose progress; damaged cloud data ignored; account deletion.
- `app/cloud/migration.test.ts`: the migration on a real Postgres (PGlite) with Supabase's auth
  schema stubbed: RLS isolation, compare-and-set, version guard, statistics, account deletion.
