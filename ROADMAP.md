## Product

- [x] v1.0.0 release: single-file HTML5 runtime, Vercel production hosting; optional GitHub Pages workflow is disabled by owner decision
- [x] Automated test suite: 103/103 passing (jsdom+Node, `npm test`) + structural smoke checks + DOM-churn budget
- [x] Playwright E2E against the production build (desktop + mobile/tablet viewports)
- [x] Stabilize boot (canvas gradient stub), TDZ (__cgAdSkipTimer), FPS honesty
- [x] Save schema v3: mode/map/adventure flags persisted and restored; corrupt data and storage quota handled
- [x] HUD panel dedup: one interaction = one panel action
- [x] Gold/score tamper guard: clamp (not reject) legitimate large writes; granted-gold accounting
- [x] Repo hygiene: no committed build artifacts, committed package-lock.json, reproducible npm ci
- [ ] Add polished 30–45s gameplay GIF/video for README demo
- [ ] Expand difficulty/balance pass based on player retention data
- [ ] Physical-device testing (documented as NOT RUN in this release)

## Growth

See [/docs/GROWTH_PLAYBOOK.md](./docs/GROWTH_PLAYBOOK.md).
