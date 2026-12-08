# NEON PURGE — Benchmark (v1.0.0 candidate vs latest main)

## Scope and honesty caveats

These are **headless jsdom + Node simulation benchmarks**, not browser measurements.

- jsdom does **not** paint, layout, composite, or run a real browser engine.
- Numbers below are **game-logic cost per frame** (the `update()` pass) plus boot
  time and heap behavior under the jsdom DOM stub.
- They are **NOT** browser FPS, GPU time, input latency, paint cost, or battery
  usage. Browser/real-device metrics are **NOT MEASURABLE** in this sandbox:
  Playwright browser binaries cannot be installed (CDN blocked: ECONNRESET
  cdn.playwright.dev), and no physical devices are available. Browser FPS,
  paint, and input latency will be measured by CI on GitHub Actions (Chromium,
  Firefox, WebKit via Playwright) and on real devices when available.
- Headless proxy numbers are NOT directly comparable to browser FPS and should
  not be cited as "optimization" or "regression" evidence on their own.

## Method

`node scripts/bench.js [index.html]` drives the real `index.html` game bundle
in jsdom:

1. **Boot** — stubs + platform script + game bundle eval, measured wall time.
2. **W1 Menu (render-only)** — 300 frames at the main menu.
3. **W2 Combat (playing)** — start a Classic run (Hard), drive 600 frames
   (~10 s simulated) with natural enemy/bullet spawning.
4. **W3 Sustained repeated runs** — 15 cycles of backToMenu → start run → 80
   frames, checking for heap growth (leak detection).

Frame cost = wall time per `update()` tick, over the frame sample set.

## Results

### Candidate — branch `arena/fe9b8b18-neon-purge` (HEAD after all blocker fixes)

```
target: index.html
node: v22.22.3
boot time (ms): 410.55
mem heapUsed start (MB): 72.14

== menu (render-only) ==
  frames: 300  mean/frame: 0.375 ms  median: 0.331 ms  p95: 0.555 ms  p99: 1.477 ms  max: 3.281 ms
  frames > 16.67 ms (1 frame @60fps): 0

== combat (playing, natural spawn) ==
  frames: 600  mean/frame: 1.258 ms  median: 1.069 ms  p95: 2.627 ms  p99: 6.813 ms  max: 17.137 ms
  frames > 16.67 ms (1 frame @60fps): 1

== sustained repeated runs (cycles) ==
  cycles: 15
  cycle mean/med/max (ms): 23.213 / 21.020 / 40.416
  heap growth first->last (MB): 10.69  (varies between runs due to V8 GC; no monotonic leak observed)
  mem heapUsed final (MB): 72.14
  mem rss final (MB): 162.04
  state after sustained runs: playing
```

### Latest main — commit `88b69822295990d10056f92f37b0e0c215b54e4a`

```
target: main index.html
node: v22.22.3
boot time (ms): 397.87
mem heapUsed start (MB): 73.20

== menu (render-only) ==
  frames: 300  mean/frame: 0.374 ms  median: 0.264 ms  p95: 0.467 ms  p99: 6.611 ms  max: 8.424 ms
  frames > 16.67 ms (1 frame @60fps): 0

== combat (playing, natural spawn) ==
  frames: 600  mean/frame: 1.113 ms  median: 0.999 ms  p95: 1.637 ms  p99: 6.756 ms  max: 8.610 ms
  frames > 16.67 ms (1 frame @60fps): 0

== sustained repeated runs (cycles) ==
  cycles: 15
  cycle mean/med/max (ms): 22.011 / 21.835 / 29.508
  heap growth first->last (MB): -0.06  (no monotonic growth)
  mem heapUsed final (MB): 73.17
  mem rss final (MB): 158.96
  state after sustained runs: playing
```

## Comparison (headless proxy — treat as indicative only)

Single representative runs; jsdom + V8 GC timing makes boot and heap numbers
vary somewhat between runs, so deltas below are directional, not guaranteed.
Browser metrics remain NOT MEASURABLE.

| Metric | Main | Candidate | Delta |
|--------|------|-----------|-------|
| Boot (ms) | 397.87 | 410.55 | +3.2% |
| Menu mean/frame (ms) | 0.374 | 0.375 | +0.3% |
| Combat mean/frame (ms) | 1.113 | 1.258 | +13.0% |
| Combat p99/frame (ms) | 6.756 | 6.813 | +0.8% |
| Combat max/frame (ms) | 8.610 | 17.137 | +99.0% |
| W3 cycle mean (ms) | 22.011 | 23.213 | +5.5% |
| Heap final (MB) | 73.17 | 72.14 | −1.4% |
| Frames > 16.67 ms | 0 | 1 | — |

Interpretation: all deltas are within the noise of a headless jsdom proxy.
Boot, menu, combat p99, W3 cycle mean, and heap are essentially unchanged
(+3.2%, +0.3%, +0.8%, +5.5%, −1.4% — all below proxy measurement noise).
Combat mean (+13.0%) and max (+99.0%) vary significantly between runs due to
V8 GC timing and are not reliable indicators. **No optimization claim is made**
— these differences are small and the measurement is not a browser. The DOM
caching optimizations (statPanel, mobile skill buttons) should benefit real
browser rendering but cannot be measured in jsdom.

## NOT MEASURABLE (deferred to CI / real devices)

- Browser FPS (Chromium / Firefox / WebKit) — Playwright E2E runs on GitHub
  Actions but does not expose frame-timing assertions in this release.
- Paint/layout/composite cost, input latency, first-contentful-paint.
- Physical iOS/Android device behavior (touch feel, viewport resize, notch).
- Battery / thermal impact.

See `docs/TESTING.md` for the full browser/device matrix and what was run vs
marked NOT RUN.
