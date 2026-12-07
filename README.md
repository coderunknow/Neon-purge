# NEON PURGE — Fast-Paced Neon Arena Shooter

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)
[![CI](https://github.com/coderunknow/Neon-purge/actions/workflows/ci.yml/badge.svg)](https://github.com/coderunknow/Neon-purge/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/tests-smoke%20checks-blue)](#quality-checks)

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
- Keyboard/mouse and mobile-oriented controls

## Quality Checks

- Automated: `node tests/smoke.mjs` (no dependencies, Node 18+) — validates script syntax, asset references, DOM id wiring, inline handlers, and banned leftovers. CI runs this on every push/PR (`.github/workflows/ci.yml`)
- Manual smoke check: launch game, start run, move/attack, use pause/shop/craft/stats UI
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
