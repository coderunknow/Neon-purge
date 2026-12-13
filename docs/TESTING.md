# NEON PURGE — Testing

## Automated suites

| Suite | Command | What it covers | Environment |
|-------|---------|----------------|-------------|
| Structural smoke checks | `npm run smoke` | index.html shell, script compilation, asset references, DOM id wiring, inline handlers, banned leftovers | Node 20+ (no browser) |
| Unit/integration suite | `npm test` | Boot, classic/adventure runs, pause/resume, run save + continue, corrupt/quota storage, HUD panel dedup, keyboard + mobile joystick, honest FPS | jsdom + Node (headless DOM) |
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

## Browser / device matrix (v1.0.0)

All matrix entries below were executed with **browser emulation via Playwright** unless marked **physical**.

| Configuration | Engine | Viewport | Input | Status |
|---------------|--------|----------|-------|--------|
| Desktop Chrome | Chromium | 1280×720 | keyboard/mouse | E2E (CI) |
| Desktop Firefox | Firefox | 1280×720 | keyboard/mouse | E2E (CI) |
| Desktop Safari | WebKit | 1280×720 | keyboard/mouse | E2E (CI) |
| Mobile Chrome | Chromium | 390×844 | touch (emulated) | E2E (CI) |
| Mobile Safari | WebKit | 390×844 | touch (emulated) | E2E (CI) |
| Tablet (iPad, gen 11) | WebKit | 656×944 | touch (emulated) | E2E (CI) |
| Physical phone | — | — | touch | NOT RUN — no physical device available |
| Physical tablet | — | — | touch | NOT RUN — no physical device available |

"NOT RUN" entries are browser-emulation placeholders; they are **not** physical-device results and must not be cited as physical testing.

## Physical devices

No physical iOS/Android devices are available in this environment, so physical-device testing was not performed for v1.0.0. Mobile behavior was verified through Playwright device emulation (touch pointer events, viewport-based CSS, joystick input) and through the jsdom mobile test (logic only — no paint/layout).

When physical devices become available, verify:
- Joystick move/aim/release and multitouch cancellation on real touch screens
- Viewport resize when the browser chrome shows/hides (address bar)
- Canvas/HUD clipping on notched or round-cutout displays
- Audio autoplay after first user gesture

## CI

`.github/workflows/ci.yml` runs the static lint, browser-benchmark syntax check, benchmark-artifact consistency check, smoke checks (9), the jsdom suite (157 checks), the DOM-churn budget, the canvas draw-call budget, the behavioural benchmark gate, the production build, version consistency, `npm audit`, and Playwright E2E across all 6 projects (Chromium, Firefox, WebKit desktop; Chrome, Safari mobile; iPad tablet) on every push/PR. Each E2E matrix runner installs only its required browser engine.

`.github/workflows/pages.yml` deploys to GitHub Pages only when Pages is enabled and the matching CI run succeeded. While Pages is disabled by owner decision, the workflow emits a notice and skips the deploy job; it does not fail. The pre-deploy quality gates and post-deployment smoke test run only on an enabled Pages deployment. Production hosting is through Vercel; Vercel deployment and rollback are outside this workflow.

Manual Pages deployment can be triggered via `workflow_dispatch` from the Actions tab on `main`, when Pages is enabled.

## Related Documentation

- `docs/PAGES_RECOVERY.md` — GitHub Pages deployment recovery and rollback procedure
- `docs/RELEASE_CHECKLIST.md` — Pre-release checklist and Pages settings

