## Product

- [x] v1.0.0 release: single-file HTML5 runtime, Vercel production hosting; optional GitHub Pages workflow is disabled by owner decision
- [x] v1.2.0 candidate features: six UTC-rotated daily contracts with persistent progress/streaks, three milestone achievements, and the localized accessible 19-entry gallery
- [x] Automated test suite: 164/164 passing (jsdom+Node, `npm test`) + minified production-artifact suite + structural smoke and DOM-churn budgets
- [x] Playwright E2E against the production build (desktop + mobile/tablet viewports)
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
