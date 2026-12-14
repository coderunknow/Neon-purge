## Product

- [x] v1.0.0 release: single-file HTML5 runtime, Vercel production hosting; optional GitHub Pages workflow is disabled by owner decision
- [x] v1.2.0 features: six UTC-rotated daily contracts with persistent progress/streaks, three milestone achievements, and the localized accessible 19-entry gallery
- [x] v1.2.1 audit candidate: malformed-save recovery, daily reset countdown, bounded retry/UTC-rollover preservation for daily progress, accessible locked-only achievement filtering and progress, ARSENAL prerequisite alignment, validated cloud ship-class refresh, localized share difficulty
- [x] Accessibility audit upgrades: live OS reduced-motion changes until an explicit player choice; `aria-pressed` state for binary settings and selected audio, graphics, FPS and difficulty options
- [x] Local CI on current candidate: 171 readable + 171 minified-artifact checks, all build/stress/perf/canvas/benchmark gates and 37 benchmark pairs passed; `npm run audit` reports zero vulnerabilities
- [x] Runtime-candidate E2E: PR run [49217406286](https://github.com/coderunknow/Neon-purge/actions/runs/49217406286) and push run [49217395863](https://github.com/coderunknow/Neon-purge/actions/runs/49217395863) passed 90/90 on head `d5f4e53`; the same-code push run [49218384967](https://github.com/coderunknow/Neon-purge/actions/runs/49218384967) passed 90/90 on docs-only head `4e872cb`. Its PR run [49218390789](https://github.com/coderunknow/Neon-purge/actions/runs/49218390789) failed before Mobile Safari assertions because WebKit browser installation exhausted three retries.
- [x] Accessibility benchmark rerun on frozen `74924bc` → `70255c0`: 30-pair A/B and same-candidate A/A found all seven metrics within noise. A/B cycle mean −0.466 ms (95% CI −1.039…+0.018, `p=0.2005`), heap growth +0.202 MB (−0.343…+1.017, `p=0.8555`); A/A cycle mean +0.124 ms (−0.392…+0.583, `p=0.3616`), heap +0.034 MB (−0.824…+0.819, `p=1.0000`). The first `c9fd29e` A/B's nominal adverse cycle result was not reproduced; impact remains inconclusive, details in `BENCHMARK.md`
- [x] Pushed source, tests, docs and frozen-baseline benchmark artifacts to PR #16; the runtime candidate's push/PR Actions runs passed, and the later same-SHA push workflow passed every project
- [ ] Latest PR check on docs-only head `4e872cb`: [49218390789](https://github.com/coderunknow/Neon-purge/actions/runs/49218390789) has one Mobile Safari browser-install failure after three download retries (its tests were skipped); identical-SHA push run [49218384967](https://github.com/coderunknow/Neon-purge/actions/runs/49218384967) passed 90/90. Refresh the PR run before merge
- [ ] Fresh CodeRabbit review: manual request posted at [comment 7688444335](https://github.com/coderunknow/Neon-purge/pull/16#issuecomment-7688444335); the CodeRabbit check remains skipped and no new review has appeared, so review status is still outstanding
- [ ] Keep PR #16 open: do not merge before 2026-12-14 07:00 UTC and until the outstanding current-candidate checks/review criteria are satisfied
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
