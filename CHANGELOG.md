# NEON PURGE — Changelog

## [Unreleased]

### Fixed
- **Vietnamese session summary**: `LANG.vi` was declared twice in `src/03-storage-i18n-graphics.js`. The second block silently replaced the first, so `SCORE`, `KILLS` and `GOLD_EARNED` fell back to English in the game-over/session summary. The two blocks are merged; the effective values of every other key are unchanged (verified by comparing the resolved tables before and after).
- **Vietnamese shop**: owned items showed English `MAXED` and the hint `tap/click to upgrade`; the cost label concatenated a raw `GOLD` instead of translating it. Added the two strings to `VI_TEXT` and routed the label through `TT()`.
- **CI (Pages)**: `pages.yml` now has a preflight that checks GitHub Pages is enabled and fails with an explicit annotation pointing at `docs/PAGES_RECOVERY.md`, instead of an opaque `deploy-pages` 404.
- **CI (E2E timeout)**: the per-test ceiling is the config's 60 s again. A 30 s CI override expired before the bounded diagnostic waits could report.
- **E2E diagnostics**: the desktop and touch panel-open/close waits and the return-to-play waits are bounded (10 s) and report the game state, panel/pause classes, input-readiness and ad-lock flags when they fail (`tests/e2e/neon-purge.spec.js`). Other `expect` assertions are unchanged.

### Tests
- Three static guards in `test/neon-purge.js`: no object literal in `src/` shadows a key (AST check); `en` and `vi` tables cover identical key sets; every literal `L()`/`TT()` key resolves in its own table. Each guard was mutation-tested: it fails on the buggy source.
- Lint now checks only the living docs and `[Unreleased]` for test counts (released CHANGELOG sections are historical).

### Benchmarks
- `scripts/bench.js --ab` runs baseline and candidate **interleaved** (A,B,A,B…), each repetition in a fresh child process, and reports **median** for every metric and **best-of-run** (minimum) for boot, menu mean, combat mean/p95/p99, cycle mean and heap growth. Combat frames over 16 ms, RSS, heap in use and DOM churn are median-only. Results JSON records the source commit, config, environment and target SHA-256.
- `benchmarks/baseline.json` is now a frozen record with provenance (commit `e3d238a`, index.html SHA-256, config). The previous file had no commit or config and could not be traced to any code.

### Performance
- World→screen projection (`w2sx`/`w2sy`) and the on-screen test (`vis`) no longer
  re-derive `cam`, `zoom`, `frameShake`, `VW` and `VH` on every call. Those values
  only change once per frame, so they are now computed once in `__npViewRefresh()`
  and cached; the per-call path is two multiplies and two adds. Together these two
  functions accounted for ~19% of sampled frame time because they run once per
  enemy, ghost, bullet, particle and HUD marker. Profiling after the change shows
  neither in the top frame-time consumers.
- The cache is invalidated once per frame in `loop()`, and again mid-frame if screen
  shake is regenerated in `render()`, so the transform is never stale. A new unit
  test reconstructs the original formula and asserts bit-identical output over 120
  live frames while the camera moves, and fails (delta ≈ 2816) if the cache is frozen.
  A second case drives a boss-death cutscene, which is the only runtime path that
  changes `zoom` (it lerps to 1.5); the transform stays bit-exact there too
  (measured delta 0 across the whole animation). Freezing `zoom` at 1 in the cache
  makes it fail with delta ≈ 1742, so the assertion genuinely covers the zoom term
  and not just camera panning.

  Evidence, stated honestly. The profiler result is large and reproducible: across
  three independent 2000-frame samples the combined self-time of `w2sx`, `w2sy` and
  `vis` fell from **16.5 / 17.5 / 19.9%** of frame time to **4.3 / 4.7 / 4.9%**
  (≈73% less work in those functions, and `w2sx`/`w2sy` no longer appear in the
  top consumers at all).

  The end-to-end wall-clock effect is smaller and, on a shared 2-core runner, not
  statistically significant. Using interleaved A/B against the frozen `7eb938c`
  baseline in fresh processes (`--no-dom-churn`, `--repeat 1`), 40 paired runs gave
  a median paired difference of **-0.016 ms/frame** with the candidate faster in
  **24/40 pairs (60%)** - but the 95% interval on that median is
  **[-0.050, +0.014] ms**, which straddles zero. An earlier 15-pair run measured
  -0.006 ms and a 9-pair pilot -0.025 ms; the effect is direction-consistent but
  its magnitude is within this machine's noise.

  What can be claimed without qualification: the per-call work is objectively gone
  (profiler), the output is bit-identical (test), and the candidate's per-run spread
  is consistently tighter (e.g. 0.317-0.454 ms vs 0.339-0.530 ms at 15 pairs). What
  cannot: a specific percentage end-to-end speedup. jsdom also stubs canvas drawing,
  so draw-call costs are invisible here - draw-bound functions were deliberately left
  alone rather than "optimised" blind.

### Tests
- New: cached world→screen transform is bit-identical to the reference formula
  (with an explicit guard that the camera actually moved, so the check cannot pass
  vacuously).
- New: cached viewport bounds match `vis()` across positions inside, on and
  beyond the edge at the live zoom, and the published bounds are centred on the
  camera with the right span. Also pins that `vis()` keeps its stricter
  `zoom > 0` guard while the transform keeps accepting any finite zoom — the
  unified cache had silently loosened the former, which would have made every
  entity count as on-screen when zoom was 0.
- New: hostile run snapshots (26 malformed inputs - wrong types, NaN/Infinity or
  negative hp, null entity arrays, unknown map/mode, future schema versions) are
  either rejected or restored coherently, and an accepted restore must satisfy the
  player invariants the game relies on (1 <= hp <= maxHp, maxHp >= 1, finite
  position). Sensitivity-checked: weakening the clamp in `restoreRunSnapshot`
  makes it fail with `maxHp=0` / `hp=-5`.
- New: starting a fresh run drops a pending boss-resume request, and the boss
  warning countdown is tracked so leaving the run cancels it. Both are
  sensitivity-checked (removing either fix fails the matching test).
- New: a boss defeat is recorded against the encounter that actually died, driven
  from a genuine Adventure run; reverting the tagging makes it fail with
  `tagged encounter 2 ... (got 1)` - the exact bug the fix addresses.
- 81 unit checks total (77 before the i18n and key-resolution guards).

### Fixes
- The Adventure boss-spawn countdown (`startBossWave`'s 1.4s timer) is now
  registered with `clearBossTimeouts()`. It was untracked, and its guard only
  compares `runId` - which a restore preserves - so leaving during the boss
  warning and then choosing Continue could let the original timer and the resumed
  spawn both fire, producing two bosses.
- `newGame()` clears `__npResumeBoss`. Continuing an unfinished boss, pausing
  before the next gameplay update, and starting a fresh run left the request
  queued, so the new run's first update spawned a boss it had not earned.
  `restoreRunSnapshot()` re-arms it afterwards, so Continue still works.
- A boss defeat is recorded against the encounter the boss was created for
  (`advEncounter` on the entity) instead of being inferred from the
  `*Spawned` flags. The second Adventure boss can begin while the first is still
  alive, so killing the first after that point used to mark the second as
  defeated - and a later save/continue then re-armed the boss the player had
  already killed while skipping the unfinished one. Saves from older builds still
  fall back to the previous inference, so their behaviour is unchanged.

### Fixes
- `isValidSavedRunSnapshot` now also rejects a snapshot whose `player.maxHp` is
  missing, non-finite or non-positive. It previously range-checked only `hp`, so a
  corrupt record with `maxHp <= 0` still offered a "Continue" button and relied
  entirely on the restore clamp to survive; every damage and heal path clamps
  against `maxHp`, so healing one of those would have been a no-op and the HUD
  would have shown a nonsense maximum. Legitimate saves are unaffected (verified
  across runs of 0, 1, 30, 120 and 400 frames - all still accepted).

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

### Fixes (audit round — PR #5)
- Death screen kept the red low-HP vignette: `updateHUD()` only runs while `state === 'playing'`, so nothing cleared it and the cached class state went stale. `die()` now clears both vignettes.
- `hideDeathOverlay()` bypassed the vignette class cache; all writes now go through `__npSetVignette()` / `__npSetSlowVignette()`.
- `@playwright/test` was never installed, so every E2E job failed instantly with `MODULE_NOT_FOUND`. Added and pinned to 1.65.2.
- `pages.yml` could publish an unverified commit: a `workflow_dispatch` skipped every CI check (the step only printed a message) and the local gate list omitted lint. Manual dispatch now requires a green CI run (including E2E) for the exact commit, and the deployed ref is `workflow_run.head_sha`.
- Both workflows used a non-existent `npm audit --audit=moderate` flag; they now call `npm run audit` (`--audit-level=moderate`).

### Performance (audit round — PR #5)
- Per-frame DOM work: **90.5 → 4.03 ops/frame (−95.5%)** — HUD writes are change-detected, HUD nodes are cached at boot, and panel/vignette/combo visibility is tracked instead of re-read.
- Combat frame mean **1.056 → 0.491 ms (−53.5%)**, p99 **5.418 → 2.750 ms (−49.2%)**, cycle mean **27.748 → 17.609 ms (−36.5%)**, heap growth **16.14 → 5.26 MB (−67.4%)** (3 isolated runs, median, vs `3f240fc`).
- Death screen no longer repaints the animated menu sky (~40 canvas ops + 28px `shadowBlur` per frame); dead-frame cost **0.90 → 0.46 ms**.

### Tests
- `tests/smoke.mjs`: dependency-free structural checks (9 checks).
- `test/neon-purge.js`: jsdom + Node suite running the real `index.html` (77 checks).
- `tests/e2e/neon-purge.spec.js`: Playwright E2E against the production build (Chromium, Firefox, WebKit; desktop, mobile, tablet viewports).

### Repo
- `index.zip` no longer tracked; comprehensive `.gitignore` (build artifacts never committed).
- `package.json` v1.0.0 with committed `package-lock.json` for reproducible `npm ci`.
- CI: `npm ci`, lint, smoke, unit tests, DOM-churn budget, benchmark gate, build, version consistency, `npm audit`, Playwright E2E (6 projects).
- Workflow guard: `scripts/lint.js` now parses both workflows as YAML and asserts the Pages deploy cannot publish a commit whose CI is red.
- Release packages are attached to GitHub Releases, never committed.

### Remaining
- Physical-device testing is NOT RUN for v1.0.0 (documented in docs/TESTING.md).
