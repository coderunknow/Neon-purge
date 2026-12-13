Thanks for helping improve NEON PURGE.

## Local setup

1. Clone the repo and enter it: `git clone https://github.com/coderunknow/Neon-purge.git && cd Neon-purge`
2. Install dependencies (from the committed lockfile): `npm ci`
3. Serve the game: `python3 -m http.server 8080`
4. Open `http://localhost:8080`

## Automated checks (run these before submitting)

- `npm run smoke` — dependency-free structural checks (CI runs this too)
- `npm test` — 161-check jsdom + Node suite against the readable `index.html`
- `npm run build && npm run test:dist` — rebuild and run the same suite against minified production output
- `npm run test:stress` — repeat 50 complete run/checkpoint/menu cycles
- `npm run build` — production build + asset/version validation
- `npm run e2e` — Playwright E2E against the production build (needs Chromium,
  Firefox and WebKit: `npx playwright install --with-deps chromium firefox webkit`)

All checks must pass. Do not weaken or skip failing tests.

## Contribution flow

1. Open or pick an issue (`good first issue` for first-time contributors)
2. Keep changes focused and scoped
3. Run the automated checks and verify the affected gameplay/UI flow locally
4. Submit a PR with a clear summary and short video/GIF when possible

## What maintainers prioritize

- Save compatibility, corruption handling, and automatic save reliability
- Gold/score accounting and tamper-guard edge cases
- No duplicate event handlers or incorrect panel transitions
- Audio error recovery and asset failures
- Memory leaks, stale timers/listeners, and lifecycle bugs
- No committed build artifacts (zips, dist/) — attach release zips to the GitHub Release

## Pull request checklist

- [ ] `npm ci` + `npm run smoke` + `npm test` + `npm run build` all pass
- [ ] I tested my changes locally
- [ ] I documented behavior changes (if any)
- [ ] I kept unrelated changes out of this PR
- [ ] I included screenshots/GIF for UI/gameplay changes
