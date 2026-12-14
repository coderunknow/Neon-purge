## Product

- [x] v1.0.0 release: single-file HTML5 runtime, Vercel production hosting; optional GitHub Pages workflow is disabled by owner decision
- [x] v1.2.0 features: six UTC-rotated daily contracts with persistent progress/streaks, three milestone achievements, and the localized accessible 19-entry gallery
- [x] v1.2.1 audit candidate: malformed-save recovery, daily reset countdown, bounded retry/UTC-rollover preservation for daily progress, accessible locked-only achievement filtering and progress, ARSENAL prerequisite alignment, validated cloud ship-class refresh, localized share difficulty
- [x] Accessibility audit upgrades: live OS reduced-motion changes until an explicit player choice; `aria-pressed` state for binary settings and selected audio, graphics, FPS and difficulty options
- [x] Current source CI: 171 readable + 171 minified-artifact checks, stress/perf/canvas/build gates; `npm audit` reports zero vulnerabilities
- [x] Current-source E2E: PR Actions run [49130848486](https://github.com/coderunknow/Neon-purge/actions/runs/49130848486) passed 90/90 executions on commit `a93a9c4` across Chromium, Firefox, WebKit, Mobile Chrome, Mobile Safari and iPad; local Playwright lacks its managed Chromium executable
- [x] Latest frozen-base 30-pair A/B + same-source 30-pair A/A: all metrics within noise; A/B heap Δ +0.099 MB (95% CI [−0.390,+0.510], `p=0.5847`), A/A heap Δ −0.047 MB (95% CI [−0.409,+0.210], `p=0.8555`). Earlier +0.555 MB A/B and +0.016 MB exploratory forced-GC results were not replicated; memory impact is inconclusive, details in `BENCHMARK.md`
- [x] Current-source PR CI passed on commit `a93a9c4` (run [49130848486](https://github.com/coderunknow/Neon-purge/actions/runs/49130848486)); local `npm run ci` + `npm run audit` also passed, zero vulnerabilities
- [ ] Fresh CodeRabbit review for the cross-tab rollover fix was requested manually; confirm completion and refresh mergeability before considering merge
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
