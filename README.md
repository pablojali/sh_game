# SHELTER

**SHELTER — Survive underground.** A single-player survival simulation web game. One person lives
alone in an underground shelter after a major disaster and must hold out until the surface is safe.
Each disaster lasts longer and is harder than the last, and comes with a bigger preparation budget:
earthquake 60 days / 5,000 cr, tsunami 180 / 9,000, volcanic eruption 270 / 14,000, nuclear
fallout 365 / 20,000, asteroid impact 365 / 26,000. The first playable scenario is the earthquake, and the player will prepare the shelter beforehand on a limited budget.

> **Status: Phase 1 — first playable prototype.** Shelter preparation, the earthquake scenario,
> an hourly simulation of the survivor, shelter and resources, seeded events, a dashboard and local
> saves. The model is a simplified prototype; see [`docs/SIMULATION.md`](docs/SIMULATION.md).

### How to play

1. **Choose the disaster** — five are listed with their length and difficulty; only the earthquake
   (60 days, difficulty 1 of 5) is playable for now.
2. **Prepare** — spend the disaster's budget (5,000 credits for the earthquake) on installations (solar panels, batteries, rain
   collector, ventilation, generator, medical supplies, radio) and on food and water (little, medium or
   lots). Each has limits and upkeep; nothing guarantees survival.
3. **Survive** — a news anchor tells what happened in a short narrated intro (click to advance),
   then the earthquake hits. The first fifth of the time (12 days) the hatch stays sealed: nobody
   goes out, whatever runs out. Set standing orders (rations, activity, sleep, heating,
   ventilation, maintenance target) and advance time by the hour, the day, or with play /
   fast-forward. Playback pauses itself on critical events.
   After that, when food or water runs out you are forced to go outside: you may come back with supplies, with
   nothing or hurt (a wound costs health at once) — or be rescued, or never come back.
   With a working **radio** you hear the search team every evening: it announces rescue sweeps
   and supply drops in your district, and the news anchor reports the damage across the city.
   News pops up with the speaker — the anchor for situation reports, the army general for
   rescues and drops. Press **Go outside**, choose how long (2, 4 or 6 hours, no turning back)
   and what for (food, water & materials, or rescue signals), and go — the right day makes a
   rescue or a good find far more likely. Every trip packs 2 L of water and a food ration from
   the stores into an 8 kg backpack, all used up on the way. Every return pops up with a summary
   of what happened outside, and the journal tells the trip on its next page.
4. The game saves on the device after every decision, every simulated day and every few seconds
   of play, and works fully offline (it installs as an app). No account is needed. Reload and
   choose **Continue**; **Saves & account** lists every game, statistics and achievements, and
   offers an optional free account to back games up and continue on other devices. See
   [`docs/PERSISTENCE.md`](docs/PERSISTENCE.md).

Every screen is designed to fit one landscape viewport without page scrolling (desktop, tablet and
phones held sideways); in portrait the layout stacks and scrolls.

The game screen is the shelter picture, full screen, with the controls laid over it: the day and
the survivor and shelter as ring gauges (top left; click to open the full panel), time, the event
log and a menu (top right), and the supplies and the day's orders always in view along the bottom.
Pulsing rings mark what can be clicked in the picture: the hatch (go outside), the radio, the
journal on the table and the medical kit. The survivor stands still unless eating, sleeping,
resting or fixing something.

---

## Languages

The game is offered in English, Spanish, German, French, Portuguese, Simplified Chinese and
Japanese (the flag on the home screen). All texts are in `src/data/i18n/`; see
[docs/I18N.md](docs/I18N.md) and the Studio's _Interface & log_ (Development → Global), which exports and imports a CSV for
translators.

## Technology stack

| Concern   | Choice                                   |
| --------- | ---------------------------------------- |
| UI        | React 19 + TypeScript 6 (strict)         |
| Build/dev | Vite 8                                   |
| Routing   | React Router 8 (declarative data router) |
| Styling   | Plain CSS + CSS Modules + design tokens  |
| Quality   | ESLint 10 (typescript-eslint), Prettier  |
| CI        | GitHub Actions (typecheck, lint, build)  |
| Hosting   | Cloudflare Pages (static, free tier)     |
| Node.js   | 24 LTS (`.nvmrc`); works with ≥ 22.22    |

No backend, database, Workers or state-management library at this stage.

---

## Local installation

Requirements: Node.js 24 LTS (or ≥ 22.22) and npm 10+.

```bash
git clone https://github.com/pablojali/sh_game.git
cd sh_game
npm ci
npm run dev
```

Open http://localhost:5173.

## Commands

| Command                | What it does                                           |
| ---------------------- | ------------------------------------------------------ |
| `npm run dev`          | Start the Vite dev server with hot reload              |
| `npm run build`        | Type-check, then build for production into `dist/`     |
| `npm run preview`      | Serve the production build locally (port 4173)         |
| `npm run typecheck`    | TypeScript project check (`tsc -b`)                    |
| `npm run lint`         | ESLint                                                 |
| `npm run lint:fix`     | ESLint with auto-fix                                   |
| `npm run format`       | Format everything with Prettier                        |
| `npm run format:check` | Verify formatting                                      |
| `npm test`             | Run the automated engine tests once                    |
| `npm run test:watch`   | Tests in watch mode                                    |
| `npm run simulate`     | Headless batch runner (see below)                      |
| `npm run check`        | typecheck + lint + format + tests (run before pushing) |

### Headless simulation runner

Plays many seeded games without the UI and reports outcomes and invariant violations:

```bash
npm run simulate -- --games 20 --days 60 --preset balanced --seed 1
```

Presets: `none`, `balanced`, `stocked`, `scavenger`, `listener` (uses the radio), `careless`. By default a simple caretaker bot
picks the maintenance target and food ration each morning; add `--passive` to disable it.

## Production build

```bash
npm run build
npm run preview   # optional local check of dist/
```

`dist/` contains `index.html`, hashed JS/CSS in `dist/bundle/`, everything from `public/` (including
the Cloudflare `_redirects` and `_headers` files).

---

## Folder structure

```
.
├── .github/workflows/ci.yml   # CI: typecheck, lint, format, tests, batch sim, build
├── docs/SIMULATION.md         # Simulation model and assumptions
├── scripts/simulate.ts        # Headless batch runner (runs the engine directly in Node)
├── public/                    # Copied verbatim into dist/ (_redirects, _headers, favicon)
├── src/
│   ├── main.tsx
│   ├── app/                   # Wiring: App, router, config, formatting
│   │   ├── game/              # GameStore (engine ↔ React bridge, playback, autosave)
│   │   └── persistence/       # IndexedDB save slot
│   ├── components/
│   │   ├── layout/            # App shell
│   │   ├── common/            # Button, Panel, Meter
│   │   ├── game/              # Game screen overlay (gauges, supplies, orders), panels, event log
│   │   ├── icons/             # Inline SVG icon set
│   │   ├── illustrations/     # Disaster artwork for the scenario picker
│   │   └── shelter/           # Data-driven shelter cross-section (preview and live)
│   ├── pages/                 # Home, NewGame, Prepare, Game, NotFound
│   ├── engine/                # Simulation engine — pure TS, no React (see its README)
│   │   └── tests/             # Vitest suites for the engine
│   ├── data/                  # JSON content: scenario list, scenario, catalogue, events, config
│   ├── types/                 # Domain types (simulation, human, shelter, resource, event, config)
│   └── styles/                # Design tokens and global CSS
├── vitest.config.ts
└── vite.config.ts
```

The project lives at the repository root (not in a `shelter-game/` subfolder) so Cloudflare Pages
needs no root-directory setting.

### Architecture principles

- **Engine independent of React.** `src/engine` is pure, deterministic TypeScript (state in → state
  out, seeded randomness, no clock), tested in Node. ESLint rejects React/UI imports there.
- **UI only renders and dispatches.** Components read engine state through selectors and send
  decisions; `GameStore` drives playback and saving. No simulation rules in components.
- **Data separate from logic.** Every price, rate and probability is in `src/data/*.json`.
- **Extensible.** Systems are separate engine modules; disasters plug in via `DisasterRegistry`;
  events are data-driven; decisions are validated against options in config.
- **Reproducible.** The seed, RNG position and decision history are part of the saved state.
- Imports use the `@/` alias for `src/`.

---

## GitHub workflow

- Repository: `pablojali/sh_game`. `main` is the production branch.
- Work on feature branches (`feature/…`, `fix/…`), open a pull request into `main`.
- CI runs on every PR and on pushes to `main`; merge only when it is green.
- Commit messages: short imperative summary (e.g. `Add shelter view placeholder`).
- Never commit `.env*` files, keys or tokens. `.gitignore` already excludes them.

## Cloudflare Pages deployment

Deployment is via Cloudflare's GitHub integration: every push to `main` deploys to production, and
every PR or branch push gets a preview URL. No API tokens are stored in this repo.

One-time setup (free plan, no paid features needed):

1. Log in at https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** tab →
   **Connect to Git**.
2. Authorize the Cloudflare GitHub app and grant it access to the `sh_game` repository only.
3. Select the repository and configure:
   - **Project name:** `sh-game` (gives `sh-game.pages.dev`)
   - **Production branch:** `main`
   - **Framework preset:** `None` (Cloudflare has no plain "Vite" preset — do **not** pick
     `VitePress`; the build command and output directory below are what matter)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** _(leave empty)_
   - **Environment variables:** none required. The Node version is read from `.nvmrc` (24). If
     your build image ignores it, add `NODE_VERSION = 24`.
4. **Save and Deploy.**

The build includes a service worker and a web app manifest, so the game installs and plays offline.
An Android app (Capacitor) carries the whole game and plays offline: see
[`docs/ANDROID.md`](docs/ANDROID.md); the latest APK is on the **android-latest** release, and an installed app updates itself at start.

Optional cloud backup (accounts on Supabase) is off until the two `VITE_SUPABASE_*` variables are
set: see [`supabase/README.md`](supabase/README.md).

## Private content studio

The Studio (`/studio` on the dev server; studio.deuxdrapeaux.eu/shelter/ online) has two parts, switched at the top of its sidebar:

- **Analysis** — how the public game is played: visits (and first-time visitors), games started,
  games being played right now (seen in the last 5 minutes) and games left mid-game; results
  (rescued early, died, reached the end, abandoned); and per scenario the average real time per
  game and the average day reached; plus the last 14 days. Read-only, refreshed every 30 s.
- **Development** — the editors, in tabs: **Global** (what every scenario shares: interface
  texts, trip screen, the media library and characters, equipment, scenario list, trips, finds,
  ads, simulation config) and one tab per scenario with its own files (intro, radio, random
  events, visuals, scenario settings).
  Scenarios with nothing to edit yet are greyed out. The tools (uploads for Claude, search,
  changes) are on every tab.

The editors change texts, characters and their avatars, story pictures, equipment, rewards, ads
and balance.

**Media.** _Global → Media → Library_ holds every picture and video of the game: story pictures,
scene photos and avatars (cropped and saved as WebP) and videos (MP4 H.264 or WebM, up to 15 MB,
uploaded as they are, into `src/assets/videos`). A scenario's _Media → Visuals_ says what shows at
each moment, a photo or a video: `opening` is a video played full screen with its sound when a new
game starts, before the anchor's intro (skippable; muted with a "Sound on" button if the browser
blocks sound); the other moments are the popups (end of the lockdown, trips…), where a video plays
silently, looped, in place of the photo. Videos are not kept offline: without a network the game
skips them. It is **not part of the
public game**: `npm run build` compiles it away (CI checks that no Studio code ships). It runs in
two places only:

- **Dev server** (`npm run dev` → http://localhost:5173/studio): _Save all to project_ writes
  every edited `src/data/*.json`; commit as usual.
- **A second, private Cloudflare Pages site** built with `npm run build:studio` (the game plus the
  Studio, for play-testing edits). Every request there asks for the studio key first (a secret
  stored only in Cloudflare), and _Commit all to main_ commits every edited file to GitHub in one
  commit (all or nothing) through `functions/api/studio`, which redeploys both sites.

**Play statistics** (`src/app/analytics/telemetry.ts`, `supabase/migrations/*_play_analytics.sql`).
The public game reports one row per browser session (a visit, flagged when it is
that browser's first, with the days since its first visit so the Analysis page can show how many
players come back after 1, 7 or 30 days) and one row per game (its random id, scenario, status,
day reached, active minutes played with idle time left out, and how it is played: survivor,
equipment bought, trips by objective and length, signals, cause of death; reported when it starts, at most once a
minute while played, and when it ends).
Signed out, no account, name, device id or address is sent; signed in, the rows carry the
account (`auth.uid()`, from the player's sign-in), the device links its earlier games to it
(`analytics_claim_games`), and the Analysis page shows each game's player (email or anonymous).
Accounts the studio leaves out (Analysis → Players, e.g. its own testers;
`analytics_excluded_users`, `supabase/migrations/*_analytics_players.sql`) are dropped from every
figure, and their devices stop sending. Players can turn it off under Account → Privacy.
Nothing is sent from the dev server, the studio site, automated browsers, or a build without the
Supabase variables. Players can only call `track_visit` / `track_game` (and, signed in,
`analytics_claim_games` / `analytics_excluded`); the tables cannot be read or written directly. The
Analysis page reads the summary (`studio_analytics`, service role only) through
`GET /api/studio/analytics`, and leaves players out through `POST /api/studio/analytics/exclude`
(`studio_exclude_player`, service role only); both need two settings on the **studio** Pages project
(`sh-studio`) — never on the public game:

- `SUPABASE_URL`: the project URL (`https://<ref>.supabase.co`);
- `SUPABASE_SECRET_KEY` (type **Secret**): a secret key from Supabase → Project Settings → API
  Keys → _Create new secret key_.

On the dev server, put the same two in a git-ignored `.env.local` instead.

**Uploads for Claude** (Tools in the Studio sidebar): the pictures and videos Claude asked for
(listed in `src/pages/Studio/inbox.ts`). Each card shows its state: _in the game_ (with what the game
uses now), _uploaded, waiting for Claude_, _missing_ or _optional_, and a summary on top lists what is
missing. Picked files wait in the page (_ready to save_, with an Undo) until **Save**, which sends
them all together: kept as they are in `inbox/` at the root of the repository (written to disk on
the dev server, one commit on `main` on the studio site); nothing there ships, since the builds
only take `src` and `public`. PNG, JPG, WebP, GIF, WebM, MP4 or MOV, up to 15 MB each (12 files,
60 MB per save); saving again under a name replaces the file. Uploads show their preview
(read back through `/api/studio/inbox/raw`), and the **shelter layers** (transparent PNGs the size
of the whole shelter picture, 2720×1530, checked before uploading) are stacked in a preview, with a
switch per layer, to check that they line up. `scripts/shelter-layers.py` turns them into the trimmed WebPs of
`src/assets/shelter` and prints each one's position for `LAYER` in `ShelterView.tsx`. `scripts/survivor-sprites.py` turns the survivor videos (WebM with alpha) into the sprite strips of
`src/assets/survivor` (walking, sitting, kneeling to repair) for `SPRITES` in the same file, and
the rescue helicopter video into `src/assets/surface/helicopter.webp`.

How the lock works: `functions/_middleware.ts` runs on every request of the studio site. Without a
session it shows a key form; the right key sets a signed, HttpOnly session cookie for 30 days
(changing the key signs everyone out; `/studio-logout` signs out). Wrong keys are slowed down, and
keys shorter than 24 characters are refused. A studio deployment without `STUDIO_KEY` is shut
(503), not open. On the public game, its build's `_routes.json` only routes `/api/studio/*` to
functions, which answers 404 there because the studio variables are not set.

Where it lives: **studio.deuxdrapeaux.eu/shelter/**. The studio build uses Vite's `base: '/shelter/'`
(the public game and the dev server stay at `/`), and its root opens the Studio (`/studio` still
works). The hub at studio.deuxdrapeaux.eu (another repository) takes `/shelter/<rest>`, asks
`sh-studio` for `/<rest>` with the same cookies and `x-forwarded-prefix: /shelter`, and turns
redirects to `/x` into `/shelter/x`. So the app never writes a path starting with `/`: the router's
basename, the API (`studioApi()` in `src/pages/Studio/api.ts`), pictures, downloads and links all go
through `import.meta.env.BASE_URL`, and the key form posts to the forwarded prefix
(`studio-server/base.ts`). The session cookie is the site's own (no `Domain`): the hub passes it on
and the site checks it as always. Opened directly, `sh-studio.pages.dev` sends `/` to `/shelter/`,
serves `/shelter/<rest>` itself and still asks for the key. The hub draws a fixed 44 px bar on top
and sets `--dd-studio-bar: 44px`; every full-height or fixed-to-the-top layout subtracts
`var(--dd-studio-bar, 0px)`, which is 0 without the hub. The studio build registers no service
worker and keeps `X-Frame-Options: DENY`. `src/pages/Studio/studioBase.test.ts` builds it and serves
it through a stand-in for the hub.

### One-time setup of the studio site (free plan)

1. **Studio key.** Generate a long random key, e.g. `openssl rand -base64 32`, and keep it in your
   password manager.
2. **GitHub token.** GitHub → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token: repository access _Only select repositories_ →
   `sh_game`; Permissions → Repository → _Contents: Read and write_. Set an expiry you will
   remember to renew.
3. **Pages project.** Workers & Pages → Create → Pages → Connect to Git → `sh_game` again:
   - Project name: `sh-studio` (gives `sh-studio.pages.dev`)
   - Production branch: `main`; Framework preset: `None`
   - Build command: `npm run build:studio`; Build output directory: `dist`
   - Environment variables (expand the section before deploying), all on this project only:
     - `STUDIO_KEY` (type _Secret_): the key from step 1
     - `GITHUB_TOKEN` (type _Secret_): the token from step 2
     - `GITHUB_REPO`: `pablojali/sh_game`
     - `GITHUB_BRANCH`: `main`
   - Save and Deploy. If you add the variables after the first deploy, redeploy (Deployments → …
     → Retry deployment): they apply from the next deploy.
4. Open `https://sh-studio.pages.dev` in a private window: it must go to `/shelter/` and ask for
   the key. Behind the hub: `https://studio.deuxdrapeaux.eu/shelter/`.

Never set these variables on the public `sh-game` project.

### SPA routing

`public/_redirects` contains `/*  /index.html  200`, so deep links and refreshes on any client route
serve the app and React Router decides what to show (unknown routes show the in-app 404). Real files
(`/bundle/*`, `/favicon/*`, `/assets/*`) are still served directly because Cloudflare serves existing
static files before applying redirects.

### Headers

`public/_headers` sets basic security headers on every response and long-term immutable caching
for content-hashed files in `/bundle/*`. Unhashed files in `/assets/` keep the default caching.
