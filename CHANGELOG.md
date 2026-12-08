# NEON PURGE — Changelog

## [v1.0.0] — 2026-12-08

### Highlights
- First stable release: single-file HTML5 arena shooter, no build step, no dependencies for local play.
- Primary host: GitHub Pages (automated production build + deploy on merge to `main`).
- Ads disabled for v1.0.0; CrazyGames SDK integration retained but inert unless available.

### Fixes (reconciles PR #2 and PR #3)
- Removed the stale Cloudflare challenge beacon (`/cdn-cgi` iframe + captured token) from `index.html`.
- Removed never-bundled `.mp3` music fallback URLs; error recovery now skips to the next track instead of burning guaranteed 404s.
- Tamper guard now clamps (instead of silently rejecting/destroying) oversized gold and score writes; `addGold` only counts actually-granted gold into `stats.goldEarned`.
- `backToMenu` always force-saves an in-progress run (previously the 15s save throttle could drop a short run).
- Ad reward gold routes through the tamper-guarded `addGold` setter.
- HUD SHOP/CRAFT/STATS buttons bound once (`pointerup` only) — one tap opens a panel exactly once; re-tap while open is a no-op.
- Pause-panel SHOP remembers it was opened from pause, so BACK returns to the pause panel.
- Save schema v3: `gameMode`, `selectedAdventureMap`, and adventure progression flags (boss spawns, UFO, twisters) are persisted and restored; quest progress is preserved exactly across reload; incompatible/corrupt saves are rejected safely; storage quota failures do not crash.
- FPS measurement uses unclamped real elapsed time (honest under frame stalls).
- Boot/TDZ and lifecycle hardening already in `main` is retained and covered by tests.

### Tests
- `tests/smoke.mjs`: dependency-free structural checks (9 checks).
- `test/neon-purge.js`: jsdom + Node suite running the real `index.html` (17 checks).
- `tests/e2e/neon-purge.spec.js`: Playwright E2E against the production build (Chromium, Firefox, WebKit; desktop, mobile, tablet viewports).

### Repo
- `index.zip` no longer tracked; comprehensive `.gitignore` (build artifacts never committed).
- `package.json` v1.0.0 with committed `package-lock.json` for reproducible `npm ci`.
- CI: `npm ci`, smoke, unit tests, build, version consistency, `npm audit`, Playwright E2E.
- Release packages are attached to GitHub Releases, never committed.

### Remaining
- Physical-device testing is NOT RUN for v1.0.0 (documented in docs/TESTING.md).
