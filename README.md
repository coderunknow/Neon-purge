# NEON PURGE — Fast-Paced Neon Arena Shooter

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)
[![Build](https://img.shields.io/badge/build-passing-brightgreen)](#quick-start)
[![Tests](https://img.shields.io/badge/tests-manual%20smoke%20checks-blue)](#quality-checks)

NEON PURGE is a browser-based top-down arena shooter focused on **fast runs, high readability combat, and replayable power builds**.

## Who this is for

- Players who like survivor-style escalation and boss pressure
- Web game developers learning large single-file HTML5 canvas games
- Creators looking for a playable open-source shooter base to fork

## Why this exists

NEON PURGE is built to deliver a stylish cyber-neon combat loop that runs directly in the browser, with no install and fast iteration for gameplay updates.

## Demo

- Play locally in under 1 minute (see Quick Start below)
- Add your short gameplay GIF/video at `Assets/demo.gif` and embed it here:

```md
![NEON PURGE Demo](Assets/demo.gif)
```

## Quick Start

### Option A: Run with Python

```bash
cd /home/runner/work/Neon-purge/Neon-purge
python3 -m http.server 8080
```

Open: `http://localhost:8080`

### Option B: Open directly

Open `/home/runner/work/Neon-purge/Neon-purge/index.html` in a browser.

## Core Gameplay

- Arena survival with wave pressure and scaling threats
- Multiple weapon slots and active skills
- Boss encounters, minimap, HUD progression, and upgrade economy
- Keyboard/mouse and mobile-oriented controls

## Automated Testing

NEON PURGE includes a 12-test jsdom+Node suite that exercises the real single-file `index.html`
in a headless DOM (no browser required). It covers boot, state transitions, persistence,
HUD panel single-fire, save/continue, input handling, mobile joystick, and FPS honesty.

### Run the tests

```bash
npm install
npm test
```

The suite validates:

| # | Test | What it covers |
|---|------|----------------|
| 1 | Boot smoke | No exceptions, menu state, SDK unavailable (local platform) |
| 2 | New Classic run | Difficulty select, start, wave HUD |
| 3 | New Adventure run | Map select, weather applied, mode preserved |
| 4 | Pause / resume | State transitions, panel open/close |
| 5 | Back to menu | Run save persisted, CONTINUE button shown |
| 6 | HUD panel single-fire | One tap = one panel open (no double-fire) |
| 7 | Save / Continue restore | Mode, map, weather, boss flags, UFO, twisters, quests |
| 8 | Corrupt save rejection | Incompatible/corrupt data safely ignored |
| 9 | Storage quota survival | Quota failure does not crash |
| 10 | Desktop keyboard | B/K/TAB open shop/craft/stats |
| 11 | Mobile mode | Resize, joystick move/aim/release |
| 12 | FPS honesty | Real elapsed-time measurement under frame stall |

**Honest limitations:** jsdom does not paint, layout, or run a real browser engine, so
this covers logic/state/persistence — not real-device rendering or touch feel. Real-device
and playable-build checks remain manual (see manual smoke check below).

### Manual smoke check

- Launch game, start run, move/attack, use pause/shop/craft/stats UI
- Cross-check both desktop and mobile layouts if available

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

## SEO Keywords

`neon shooter`, `html5 canvas game`, `browser arena shooter`, `top-down cyberpunk game`, `open source web game`, `survivor-like web game`
