## Product

- [x] v1.0.0 release: single-file HTML5 runtime, Vercel production hosting; optional GitHub Pages workflow is disabled by owner decision
- [x] v1.2.0 features: six UTC-rotated daily contracts with persistent progress/streaks, three milestone achievements, and the localized accessible 19-entry gallery
- [x] v1.2.1 audit candidate: malformed-save recovery, daily reset countdown, bounded retry/UTC-rollover preservation for daily progress, accessible locked-only achievement filtering and progress, ARSENAL prerequisite alignment, validated cloud ship-class refresh, localized share difficulty
- [x] Accessibility audit upgrades: live OS reduced-motion changes until an explicit player choice; `aria-pressed` state for binary settings and selected audio, graphics, FPS and difficulty options
- [x] Local CI on current candidate: 171 readable + 171 minified-artifact checks, all build/stress/perf/canvas/benchmark gates and 37 benchmark pairs passed; `npm run audit` reports zero vulnerabilities
- [x] Runtime-candidate E2E: PR run [49217406286](https://github.com/coderunknow/Neon-purge/actions/runs/49217406286) and push run [49217395863](https://github.com/coderunknow/Neon-purge/actions/runs/49217395863) passed 90/90 on head `d5f4e53`; both later runs on docs-only head `ccb7ff6` also passed 90/90: PR [49219453322](https://github.com/coderunknow/Neon-purge/actions/runs/49219453322), push [49219458584](https://github.com/coderunknow/Neon-purge/actions/runs/49219458584). An intermediate `4e872cb` PR run had a transient WebKit install failure, not a test assertion failure.
- [x] Accessibility benchmark rerun on frozen `74924bc` → `70255c0`: 30-pair A/B and same-candidate A/A found all seven metrics within noise. A/B cycle mean −0.466 ms (95% CI −1.039…+0.018, `p=0.2005`), heap growth +0.202 MB (−0.343…+1.017, `p=0.8555`); A/A cycle mean +0.124 ms (−0.392…+0.583, `p=0.3616`), heap +0.034 MB (−0.824…+0.819, `p=1.0000`). The first `c9fd29e` A/B's nominal adverse cycle result was not reproduced; impact remains inconclusive, details in `BENCHMARK.md`
- [x] Pushed source, tests, docs and frozen-baseline benchmark artifacts to PR #16; the runtime candidate's push/PR Actions runs passed, and the later same-SHA push workflow passed every project
- [x] Latest PR check recovered on docs-only head `ccb7ff6`: PR run [49219453322](https://github.com/coderunknow/Neon-purge/actions/runs/49219453322) and matching push run [49219458584](https://github.com/coderunknow/Neon-purge/actions/runs/49219458584) passed; all six E2E projects passed 90/90
- [x] PR #16 is merged into `main` as `b1d2b6c`, which closes that review round; its open CodeRabbit request was overtaken by the merge rather than left pending. The next review cycle runs on PR #17.
- [x] PR #17 review round: Codex reviewed and found one real defect (the streak cell rendered `% 10`, so the 10th/20th/30th showed "0") — fixed in `46b6424`, thread resolved, mutation-verified. Playwright passed 17/17 on all six projects in run [49289227364](https://github.com/coderunknow/Neon-purge/actions/runs/49289227364)
- [ ] CodeRabbit cannot review this repo automatically (fewer than 10 stars) and needs its web-UI "Trigger review" checkbox, which this session cannot tick; `@coderabbitai review` was posted at [comment 7696585076](https://github.com/coderunknow/Neon-purge/pull/17#issuecomment-7696585076) and the check returned to `skipping` with no review. Qodo is paused (trial ended), Copilot is out of quota
- [ ] Keep PR #17 open: do not merge before 2026-12-14 13:00 UTC and until every current-candidate check and the review criteria are satisfied
- [x] Feedback-path audit on frozen `b1d2b6c` (`arena/dd05abfd-neon-purge`): localized banners, quest chrome, float text, artifact codex and 24 static accessible names; polite live region for banners and unlocks; spatial grid cleared on reset and on Adventure evacuation; all five entity pools cleared by `newGame()`; 173 → 191 checks, all green on both the readable source and the minified artifact
- [x] Deterministic DOM budget for the quest renderer (`npm run test:quest-dom`): 3121 → 0 element creations per 240 quest-state changes, measured through a hook present in both bundles so no timing noise is involved
- [x] Benchmark-method correction: the 9-pair `cycle mean −12.4 % (p=0.039) IMPROVED` verdict is retracted. The byte-identical A/A control at 21 pairs still shows −7.7 % / +54 % deltas, so no timing improvement is claimed for this change; details in `BENCHMARK.md`
- [x] Test-suite memory fixed at the root: `bootDesktop()` windows are now released per case, and the residual ~5 MB/window jsdom `vm`-context retention is covered by a documented `--max-old-space-size=3072` ceiling
- [ ] Physical-device verification of the new live-region announcements remains NOT RUN (no physical devices or screen reader available)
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
