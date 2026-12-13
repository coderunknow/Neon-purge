## Product

- [x] v1.0.0 release: single-file HTML5 runtime, Vercel production hosting; optional GitHub Pages workflow is disabled by owner decision
- [x] v1.2.0 features: six UTC-rotated daily contracts with persistent progress/streaks, three milestone achievements, and the localized accessible 19-entry gallery
- [x] v1.2.1 audit candidate: malformed-save recovery, daily reset countdown, bounded retry/UTC-rollover preservation for daily progress, accessible locked-only achievement filtering and progress, ARSENAL prerequisite alignment, validated cloud ship-class refresh, localized share difficulty
- [x] Current source CI: 169 readable + 169 minified-artifact checks, stress/perf/canvas/build gates; `npm audit` reports zero vulnerabilities
- [x] Current-source E2E: PR Actions run [49128751752](https://github.com/coderunknow/Neon-purge/actions/runs/49128751752) passed 90/90 executions across Chromium, Firefox, WebKit, Mobile Chrome, Mobile Safari and iPad; local Playwright lacked its managed Chromium executable
- [x] Previous candidate E2E: GitHub Actions passed 90/90 executions across Chromium, Firefox, WebKit, Mobile Chrome, Mobile Safari and iPad
- [x] Frozen-base 30-pair A/B + same-source 30-pair A/A: timing metrics within noise; standard heap-growth proxy has a nominal +0.555 MB signal (unadjusted `p=0.0161`), while forced-GC diagnostic estimates +0.016 MB; no performance-improvement claim, caveats in `BENCHMARK.md`
- [x] Current-source PR and push CI passed on commit `2c04d6a` (runs [49128751752](https://github.com/coderunknow/Neon-purge/actions/runs/49128751752) and [49128747100](https://github.com/coderunknow/Neon-purge/actions/runs/49128747100))
- [ ] CodeRabbit review for the latest follow-up is in progress; refresh mergeability after it completes
- [ ] Keep PR #16 open: do not merge before 2026-12-14 05:00 UTC or while the heap-growth finding remains unresolved
- [ ] Physical-device E2E remains NOT RUN (no physical devices available)
- [x] Stabilize boot (canvas gradient stub), TDZ (__cgAdSkipTimer), FPS honesty
- [x] Save schema v3: mode/map/adventure flags persisted and restored; corrupt data and storage quota handled
- [x] HUD panel dedup: one interaction = one panel action
- [x] Gold/score tamper guard: clamp (not reject) legitimate large writes; granted-gold accounting
- [x] Session-pref durability + resume clarity: difficulty/game-mode persist across reloads (tamper-guarded), CONTINUE states the saved run (wave/map + time), boss bar shows a live HP %, vi i18n leaks (GOLD) closed, DASH TRAINING quest counts only paid dashes
- [x] Repo hygiene: no committed build artifacts, committed package-lock.json, reproducible npm ci
- [x] Top-5 run archive, instant keyboard retry, top-3 damage breakdown, boot-time settings schema guard
- [ ] Add polished 30–45s gameplay GIF/video for README demo
- [ ] Expand difficulty/balance pass based on player retention data
- [ ] Physical-device testing (documented as NOT RUN in this release)

## Growth

See [/docs/GROWTH_PLAYBOOK.md](./docs/GROWTH_PLAYBOOK.md).
