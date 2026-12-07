# SHELTER

**SHELTER — Survive 365 days.** A single-player survival simulation web game. One person lives alone
in an underground shelter after a major disaster and must survive for a full year. The first planned
scenario is an earthquake, and the player will prepare the shelter beforehand on a limited budget.

> **Status: Phase 0 — technical foundation.** No gameplay or simulation is implemented yet. Future
> systems (physiology, food & water, energy, infrastructure, environment, events, time) will be added
> in later phases on top of the architecture described below.

---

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

| Command                | What it does                                         |
| ---------------------- | ---------------------------------------------------- |
| `npm run dev`          | Start the Vite dev server with hot reload            |
| `npm run build`        | Type-check, then build for production into `dist/`   |
| `npm run preview`      | Serve the production build locally (port 4173)       |
| `npm run typecheck`    | TypeScript project check (`tsc -b`)                  |
| `npm run lint`         | ESLint                                               |
| `npm run lint:fix`     | ESLint with auto-fix                                 |
| `npm run format`       | Format everything with Prettier                      |
| `npm run format:check` | Verify formatting                                    |
| `npm run check`        | typecheck + lint + format check (run before pushing) |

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
├── .github/workflows/ci.yml   # CI: typecheck, lint, format, build
├── public/                    # Copied verbatim into dist/
│   ├── _redirects             # Cloudflare Pages SPA fallback
│   ├── _headers               # Security + cache headers
│   ├── assets/                # Future static game assets (images, audio)
│   └── favicon/
├── src/
│   ├── main.tsx               # Entry: mounts React, loads global styles
│   ├── app/                   # App wiring: root component, router, config
│   │   ├── App.tsx
│   │   ├── config.ts          # Branding / copy (not game rules)
│   │   └── routes/            # Route table + path constants
│   ├── components/
│   │   ├── layout/            # App shell (page frame, footer)
│   │   └── common/            # Reusable UI primitives (Button, Panel)
│   ├── pages/                 # Route-level screens (Home, NotFound)
│   ├── engine/                # Future simulation engine — pure TS, no React
│   ├── data/                  # Future static game content (scenarios, items)
│   ├── styles/                # variables.css (design tokens), global.css
│   └── types/                 # Project-wide ambient/shared types
├── index.html
├── vite.config.ts
├── tsconfig*.json             # app + node project references, strict mode
└── eslint.config.js
```

The project lives at the repository root (not in a `shelter-game/` subfolder) so Cloudflare Pages
needs no root-directory setting.

### Architecture principles

- **Engine independent of React.** `src/engine` will hold pure, deterministic TypeScript modules
  (state in → state out, injected randomness and time), unit-testable in Node. ESLint rejects any
  import of React or UI folders from `src/engine`.
- **UI only renders and dispatches.** Components show engine state and send player intents; they do
  not compute simulation results or contain gameplay rules.
- **Data separate from logic.** Tunable content (scenarios, items, constants) goes in `src/data`.
- **Systems as modules.** Each future system gets its own folder in `src/engine` with a small public
  API, so new systems can be added without rewriting existing ones. See `src/engine/README.md`.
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

### SPA routing

`public/_redirects` contains `/*  /index.html  200`, so deep links and refreshes on any client route
serve the app and React Router decides what to show (unknown routes show the in-app 404). Real files
(`/bundle/*`, `/favicon/*`, `/assets/*`) are still served directly because Cloudflare serves existing
static files before applying redirects.

### Headers

`public/_headers` sets basic security headers on every response and long-term immutable caching
for content-hashed files in `/bundle/*`. Unhashed files in `/assets/` keep the default caching.
