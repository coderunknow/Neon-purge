# NEON PURGE — Testing

## Automated suites

| Suite | Command | What it covers | Environment |
|-------|---------|----------------|-------------|
| Structural smoke checks | `npm run smoke` | index.html shell, script compilation, asset references, DOM id wiring, inline handlers, banned leftovers | Node 20+ (no browser) |
| Unit/integration suite | `npm test` | Boot, classic/adventure runs, pause/resume, run save + continue, corrupt/quota storage, HUD panel dedup, keyboard + mobile joystick, honest FPS | jsdom + Node (headless DOM) |
| Playwright E2E | `npm run e2e` | Real-browser rendering: menu, run start, pause/resume, panels, persistence, joystick input, viewports, console errors | Chromium/Firefox/WebKit (desktop), Chrome/Safari mobile, iPad tablet |

Run everything:

```bash
npm ci
# The E2E suite drives real browsers, and `npm ci` does not download them.
# This is the same step CI runs; --with-deps also installs the OS libraries.
npx playwright install --with-deps chromium firefox webkit
npm run smoke && npm test && npm run build && npm run e2e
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
| Tablet (iPad Air) | WebKit | 820×1180 | touch (emulated) | E2E (CI) |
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

`.github/workflows/ci.yml` runs the static lint, smoke checks (9), the jsdom suite (88 checks), the DOM-churn budget, the canvas draw-call budget, the behavioural benchmark gate, the production build, version consistency, `npm audit`, and Playwright E2E across all 6 projects (Chromium, Firefox, WebKit desktop; Chrome, Safari mobile; iPad tablet) on every push/PR.

`.github/workflows/pages.yml` additionally verifies the build before deploying to GitHub Pages — gated on CI `workflow_run` success, with pre-deploy quality gates (smoke + unit + build + version + audit) and a post-deployment smoke test against the live Pages URL.

Manual deployment can be triggered via `workflow_dispatch` from the Actions tab.

## Related Documentation

- `docs/PAGES_RECOVERY.md` — GitHub Pages deployment recovery and rollback procedure
- `docs/RELEASE_CHECKLIST.md` — Pre-release checklist and Pages settings

