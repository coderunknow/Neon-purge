# NEON PURGE — Fast-Paced Neon Arena Shooter

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)
[![CI](https://github.com/coderunknow/Neon-purge/actions/workflows/ci.yml/badge.svg)](https://github.com/coderunknow/Neon-purge/actions/workflows/ci.yml)
[![version](https://img.shields.io/badge/version-v1.0.0-blue)](#release)
[![Tests](https://img.shields.io/badge/tests/jsdom%20%2B%20Playwright-blue)](#quality-checks)

NEON PURGE is a browser-based top-down arena shooter focused on **fast runs, high readability combat, and replayable power builds**.

## Who this is for

- Players who like survivor-style escalation and boss pressure
- Web game developers learning large single-file HTML5 canvas games
- Creators looking for a playable open-source shooter base to fork

## Why this exists

NEON PURGE is built to deliver a stylish cyber-neon combat loop that runs directly in the browser, with no install and fast iteration for gameplay updates.

## Demo

- Play locally in under 1 minute (see Quick Start below)
- Hosted build: production is served through Vercel from `main`; GitHub Pages is disabled by owner decision (see CI/CD & Deployment).
- Add your short gameplay GIF/video at `Assets/demo.gif` and embed it here:

```md
![NEON PURGE Demo](Assets/demo.gif)
```

## Quick Start

### Option A: Run with Python

```bash
git clone https://github.com/coderunknow/Neon-purge.git
cd Neon-purge
python3 -m http.server 8080
```

Open: `http://localhost:8080`

### Option B: Open directly

Open `index.html` (repo root) in a browser.

## Core Gameplay

- Arena survival with wave pressure and scaling threats
- Multiple weapon slots and active skills
- Boss encounters, minimap, HUD progression, and upgrade economy
- Bounded top-5 run archive on the menu, instant `R` retry on death, and a top-3 damage breakdown
- Keyboard/mouse and mobile-oriented controls
- Auto-fire assist with persisted nearest/elite/boss targeting and `O`/`V` combat hotkeys

## Release

**v1.0.0** — single-file HTML5 runtime, no build step required for local play.
Production is served through Vercel from `main`; GitHub Pages remains disabled by
owner decision and its deploy job skips until explicitly enabled. Release
packages (ZIP of `index.html` + `Assets/`) are attached to the GitHub Release and
are never committed to the repository.

Ads are disabled for v1.0.0; the CrazyGames SDK integration remains present but
inert unless the SDK is available and `CG_ADS_ENABLED` is enabled.

## Quality Checks

### Automated

- `npm ci` — installs from the committed `package-lock.json` (reproducible)
- `npm run smoke` — dependency-free structural checks (9) (script compilation,
  asset references, DOM id wiring, inline handlers, banned leftovers). CI runs
  this on every push/PR (`.github/workflows/ci.yml`)
- `npm test` — jsdom + Node suite (157 checks) running the real `index.html`:
  boot, classic/adventure runs, pause/resume, run save + continue, corrupt and
  quota-failing storage, HUD panel deduplication, keyboard + mobile joystick,
  honest FPS measurement, i18n label paths (vi GOLD/`BOSS`/map titles), quest
  event accounting, session-pref durability (difficulty/game mode), the CONTINUE
  run summary, and the boss-bar HP readout/write budget, plus hostile
  settings blobs, HUD i18n on live language switches, run-archive tamper guards,
  and the death/entry-transition resurrection
- `npm run build` — production build to `dist/` with asset and version
  consistency validation (used by the optional GitHub Pages deployment workflow)
- `npm run e2e` — Playwright E2E against the production build on Chromium,
  Firefox, WebKit plus mobile/tablet viewports

### Manual

- Launch game, start run, move/attack, use pause/shop/craft/stats UI
- Cross-check both desktop and mobile layouts if available

## CI/CD & Deployment

- **Production** is served by **Vercel** (project `neon-purge`, production branch `main`). GitHub Pages is **disabled** by owner decision; `pages.yml` runs a preflight and **skips** the deploy job instead of failing the run, so a disabled Pages never leaves a red workflow behind. See `docs/PAGES_RECOVERY.md`.
- **Vercel** also builds PR preview deployments.
- CI runs on every push/PR: lint → browser-benchmark syntax check → benchmark-artifact consistency check → smoke checks (9) → jsdom unit tests (157) → DOM-churn budget → canvas draw-call budget → benchmark gate → build → version consistency → `npm audit` → Playwright E2E (6 projects). Each Playwright matrix job installs only the browser engine it uses.
- GitHub Pages deployment is gated on successful CI and only runs when Pages is enabled; with Pages disabled, the deploy job is skipped and the workflow remains green.
- The post-deployment HTTP 200 + asset smoke test runs only for an enabled Pages deployment. Vercel deployment/rollback is managed by the Vercel project, not `pages.yml`.
- See `docs/PAGES_RECOVERY.md` for the optional Pages workflow's recovery and rollback procedure.

## Contributing

Start with [/CONTRIBUTING.md](./CONTRIBUTING.md).

Suggested first labels:
- `good first issue`
- `help wanted`
- `balance`
- `ui`

## Roadmap

See [/ROADMAP.md](./ROADMAP.md) for planned features and growth milestones.

## Release & Promotion Workflow

- Use [/docs/RELEASE_CHECKLIST.md](./docs/RELEASE_CHECKLIST.md) for each release
- Use [/docs/GROWTH_PLAYBOOK.md](./docs/GROWTH_PLAYBOOK.md) for distribution, partnerships, and tracking
- Use [/docs/HOW_IT_WORKS.md](./docs/HOW_IT_WORKS.md) for tutorial/technical explainers
- Use [/docs/TESTING.md](./docs/TESTING.md) for the browser/device test matrix

## SEO Keywords

`neon shooter`, `html5 canvas game`, `browser arena shooter`, `top-down cyberpunk game`, `open source web game`, `survivor-like web game`
