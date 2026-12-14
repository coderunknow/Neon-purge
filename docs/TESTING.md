# NEON PURGE — Testing

## Automated suites

### Why `npm test` pins `--max-old-space-size=3072`

Each `bootDesktop()` case builds a full JSDOM window containing a second copy of the
~10k-line game script with a live requestAnimationFrame queue. `test()` now closes every
window a case registered (see `releaseDesktopBoots`), which bounds the number of *live*
windows and cuts the per-case cost from ~11 MB to ~5 MB. The remainder is not reclaimable:
an instrumented boot/close loop under `--expose-gc` still grows ~5 MB per round, because
jsdom retains the `vm` context of a closed window. Across ~100 desktop boots that is ~2 GB
of heap, which exceeds Node's default old-space on both this 3.8 GB sandbox and an
`ubuntu-latest` runner — the suite aborted with `FATAL ERROR: ... heap out of memory`
instead of printing a report. The flag makes the ceiling explicit; removing it reintroduces
that abort, and the symptom is a red CI run with no failing assertion.

| Suite | Command | What it covers | Environment |
|-------|---------|----------------|-------------|
| Structural smoke checks | `npm run smoke` | index.html shell, script compilation, asset references, DOM id wiring, inline handlers, banned leftovers | Node 20+ (no browser) |
| Production build | `npm run build` | Reassembles source, minifies only the game-script body in `dist/`, validates assets, version and scripts | Node 20+ (no browser) |
| Unit/integration suite | `npm test` | 191 checks against readable `index.html`: malformed-save recovery, failed daily-write retry, dirty UTC rollover and concurrent-tab 400-date history merge, live OS reduced-motion changes with explicit-choice protection, accessible setting states and achievement filtering/progress/localization, ship-class profile/snapshot isolation, ARSENAL gate, run sharing, gameplay, input and rendering regressions | jsdom + Node (headless DOM) |
| Production-artifact suite | `npm run test:dist` | The same 191 checks against minified `dist/index.html` | jsdom + Node (headless DOM) |
| Quest-widget DOM budget | `npm run test:quest-dom` | Counts DOM elements the quest renderer creates across 240 quest-state changes driven through `__npQA.installQuestProbe`; budget ≤12 (the pre-diff baseline created 3121) | Node 20+ (jsdom, no timings) |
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

## Browser / device matrix (v1.1.0 release candidate)

The Playwright project matrix has six targets (17 specs × 6 projects = 102 executions). On PR #17 head `5089ee5` all six projects passed 17/17 in run [49289227364](https://github.com/coderunknow/Neon-purge/actions/runs/49289227364) — chromium, firefox, webkit, mobile-chrome, mobile-safari and tablet-ipad — which is the first real-browser evidence for the two specs added in this round (live-region accessibility state, the seven-cell streak strip, and Vietnamese accessible names, artifact copy and streak labels). Head `d5f4e53` passed 90/90 in both push run [49217395863](https://github.com/coderunknow/Neon-purge/actions/runs/49217395863) and PR run [49217406286](https://github.com/coderunknow/Neon-purge/actions/runs/49217406286). On the documentation-only head `4e872cb`, push run [49218384967](https://github.com/coderunknow/Neon-purge/actions/runs/49218384967) passed 90/90, but PR run [49218390789](https://github.com/coderunknow/Neon-purge/actions/runs/49218390789) failed while installing Playwright WebKit for Mobile Safari after three retries; that job's test step was skipped, not failed on an assertion. The next documentation-only head `ccb7ff6` passed 90/90 in both push run [49219458584](https://github.com/coderunknow/Neon-purge/actions/runs/49219458584) and PR run [49219453322](https://github.com/coderunknow/Neon-purge/actions/runs/49219453322), clearing that transient install failure. A focused local Playwright attempt could not launch because this checkout has no managed Chromium executable.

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

No physical iOS/Android devices are available in this environment, so physical-device testing was not performed for the v1.1.0 candidate. All six browser-emulation projects must pass on the release PR; jsdom mobile checks cover logic only, not paint/layout or touch feel.

When physical devices become available, verify:
- Joystick move/aim/release and multitouch cancellation on real touch screens
- Viewport resize when the browser chrome shows/hides (address bar)
- Canvas/HUD clipping on notched or round-cutout displays
- Audio autoplay after first user gesture

## CI

`.github/workflows/ci.yml` runs static lint, browser-benchmark syntax and artifact consistency checks, smoke checks (9), the 191-check source suite, 50-cycle lifecycle stress, DOM/canvas/quest-DOM budgets, the behavioral benchmark gate, minified production build, the same 191 checks against `dist/index.html`, version consistency, `npm audit`, and Playwright E2E across all six projects on every push/PR. Each E2E matrix runner installs only its required browser engine. On the current source, local `npm run ci` passed all stages, including 38 schema-2 benchmark report/stat pairs and both 173-check suites; `npm run audit` found zero vulnerabilities. A focused local Playwright attempt could not launch because the managed Chromium executable is absent, so it did not reach assertions. Both GitHub Actions runs on head `d5f4e53` passed all six E2E projects (90/90). The later documentation-only head `4e872cb` had a transient WebKit browser-install failure in PR run [49218390789](https://github.com/coderunknow/Neon-purge/actions/runs/49218390789), while the same-SHA push run passed 90/90. Both runs on the next documentation-only head `ccb7ff6` passed: push [49219458584](https://github.com/coderunknow/Neon-purge/actions/runs/49219458584) and PR [49219453322](https://github.com/coderunknow/Neon-purge/actions/runs/49219453322), each 90/90. Vercel passed and Supabase Preview was skipped. CodeRabbit's check is still skipped; a fresh manual review request was posted at [comment 7688444335](https://github.com/coderunknow/Neon-purge/pull/16#issuecomment-7688444335), but no new review has appeared yet. Browser-emulation results are not physical-device testing.

`.github/workflows/pages.yml` deploys to GitHub Pages only when Pages is enabled and the matching CI run succeeded. While Pages is disabled by owner decision, the workflow emits a notice and skips the deploy job; it does not fail. The pre-deploy quality gates and post-deployment smoke test run only on an enabled Pages deployment. Production hosting is through Vercel; Vercel deployment and rollback are outside this workflow.

Manual Pages deployment can be triggered via `workflow_dispatch` from the Actions tab on `main`, when Pages is enabled.

## Related Documentation

- `docs/PAGES_RECOVERY.md` — GitHub Pages deployment recovery and rollback procedure
- `docs/RELEASE_CHECKLIST.md` — Pre-release checklist and Pages settings

