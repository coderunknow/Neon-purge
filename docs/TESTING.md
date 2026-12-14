# NEON PURGE — Testing

## Automated suites

| Suite | Command | What it covers | Environment |
|-------|---------|----------------|-------------|
| Structural smoke checks | `npm run smoke` | index.html shell, script compilation, asset references, DOM id wiring, inline handlers, banned leftovers | Node 20+ (no browser) |
| Production build | `npm run build` | Reassembles source, minifies only the game-script body in `dist/`, validates assets, version and scripts | Node 20+ (no browser) |
| Unit/integration suite | `npm test` | 171 checks against readable `index.html`: malformed-save recovery, failed daily-write retry, dirty UTC rollover and concurrent-tab 400-date history merge, live OS reduced-motion changes with explicit-choice protection, accessible setting states and achievement filtering/progress/localization, ship-class profile/snapshot isolation, ARSENAL gate, run sharing, gameplay, input and rendering regressions | jsdom + Node (headless DOM) |
| Production-artifact suite | `npm run test:dist` | The same 171 checks against minified `dist/index.html` | jsdom + Node (headless DOM) |
| Benchmark artifact consistency | `npm run check:benchmarks` | Recompute schema-2 paired stats and verify report paths, commits, bundle hashes, and metric results | Node 20+ (no browser) |
| Playwright E2E | `npm run e2e` | Real-browser rendering: menu, run start, pause/resume, panels, persistence, joystick input, viewports, console errors | Chromium/Firefox/WebKit (desktop), Chrome/Safari mobile, iPad tablet |

Run everything:

```bash
npm ci
# The E2E suite drives real browsers, and `npm ci` does not download them.
# This is the same step CI runs; --with-deps also installs the OS libraries.
npx playwright install --with-deps chromium firefox webkit
npm run ci && npm run audit && npm run e2e
```

`npm run e2e` runs all six projects and needs Chromium, Firefox **and** WebKit.
On a fresh checkout it fails with "Executable doesn't exist" until the browser
step above has run.

## Browser / device matrix (v1.2.1 audit candidate)

The Playwright project matrix has six targets (15 specs × 6 projects = 90 executions). Head `d5f4e53` passed 90/90 in both push run [49217395863](https://github.com/coderunknow/Neon-purge/actions/runs/49217395863) and PR run [49217406286](https://github.com/coderunknow/Neon-purge/actions/runs/49217406286). On the documentation-only head `4e872cb`, push run [49218384967](https://github.com/coderunknow/Neon-purge/actions/runs/49218384967) passed 90/90, but PR run [49218390789](https://github.com/coderunknow/Neon-purge/actions/runs/49218390789) failed while installing Playwright WebKit for Mobile Safari after three retries; that job's test step was skipped, not failed on an assertion. The next documentation-only head `ccb7ff6` passed 90/90 in both push run [49219458584](https://github.com/coderunknow/Neon-purge/actions/runs/49219458584) and PR run [49219453322](https://github.com/coderunknow/Neon-purge/actions/runs/49219453322), clearing that transient install failure. A focused local Playwright attempt could not launch because this checkout has no managed Chromium executable.

| Configuration | Engine | Viewport | Input | Accessibility candidate (`d5f4e53`, PR CI) |
|---------------|--------|----------|-------|-------------------------------|
| Desktop Chrome | Chromium | 1280×720 | keyboard/mouse | E2E passed (current GitHub Actions; local browser binary unavailable) |
| Desktop Firefox | Firefox | 1280×720 | keyboard/mouse | E2E passed (GitHub Actions) |
| Desktop Safari | WebKit | 1280×720 | keyboard/mouse | E2E passed (GitHub Actions) |
| Mobile Chrome | Chromium | 390×844 | touch (emulated) | E2E passed (current GitHub Actions; local browser binary unavailable) |
| Mobile Safari | WebKit | 390×844 | touch (emulated) | E2E passed (GitHub Actions) |
| Tablet (iPad, gen 11) | WebKit | 656×944 | touch (emulated) | E2E passed (GitHub Actions) |
| Physical phone | — | — | touch | NOT RUN — no physical device available |
| Physical tablet | — | — | touch | NOT RUN — no physical device available |

Browser-emulation results are **not** physical-device results and must not be cited as physical testing.

## Physical devices

No physical iOS/Android devices are available in this environment, so physical-device testing was not performed for the v1.2.1 candidate. All six browser-emulation projects passed in the current candidate's GitHub Actions run; jsdom mobile checks cover logic only, not paint/layout or touch feel.

When physical devices become available, verify:
- Joystick move/aim/release and multitouch cancellation on real touch screens
- Viewport resize when the browser chrome shows/hides (address bar)
- Canvas/HUD clipping on notched or round-cutout displays
- Audio autoplay after first user gesture

## CI

`.github/workflows/ci.yml` runs static lint, browser-benchmark syntax and artifact consistency checks, smoke checks (9), the 171-check source suite, 50-cycle lifecycle stress, DOM/canvas budgets, the behavioral benchmark gate, minified production build, the same 171 checks against `dist/index.html`, version consistency, `npm audit`, and Playwright E2E across all six projects on every push/PR. Each E2E matrix runner installs only its required browser engine. On the current source, local `npm run ci` passed all stages, including 37 schema-2 benchmark report/stat pairs and both 171-check suites; `npm run audit` found zero vulnerabilities. A focused local Playwright attempt could not launch because the managed Chromium executable is absent, so it did not reach assertions. Both GitHub Actions runs on head `d5f4e53` passed all six E2E projects (90/90). The later documentation-only head `4e872cb` had a transient WebKit browser-install failure in PR run [49218390789](https://github.com/coderunknow/Neon-purge/actions/runs/49218390789), while the same-SHA push run passed 90/90. Both runs on the next documentation-only head `ccb7ff6` passed: push [49219458584](https://github.com/coderunknow/Neon-purge/actions/runs/49219458584) and PR [49219453322](https://github.com/coderunknow/Neon-purge/actions/runs/49219453322), each 90/90. Vercel passed and Supabase Preview was skipped. CodeRabbit's check is still skipped; a fresh manual review request was posted at [comment 7688444335](https://github.com/coderunknow/Neon-purge/pull/16#issuecomment-7688444335), but no new review has appeared yet. Browser-emulation results are not physical-device testing.

`.github/workflows/pages.yml` deploys to GitHub Pages only when Pages is enabled and the matching CI run succeeded. While Pages is disabled by owner decision, the workflow emits a notice and skips the deploy job; it does not fail. The pre-deploy quality gates and post-deployment smoke test run only on an enabled Pages deployment. Production hosting is through Vercel; Vercel deployment and rollback are outside this workflow.

Manual Pages deployment can be triggered via `workflow_dispatch` from the Actions tab on `main`, when Pages is enabled.

## Related Documentation

- `docs/PAGES_RECOVERY.md` — GitHub Pages deployment recovery and rollback procedure
- `docs/RELEASE_CHECKLIST.md` — Pre-release checklist and Pages settings

