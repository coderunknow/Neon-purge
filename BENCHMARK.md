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

### Candidate — branch `arena/fe9b8b18-neon-purge` (final, HEAD 51f55f3)

```
target: index.html
node: v22.22.3
boot time (ms): 356.13
mem heapUsed start (MB): 70.84

== menu (render-only) ==
  frames: 300  mean/frame: 0.342 ms  median: 0.251 ms  p95: 0.363 ms  p99: 3.597 ms  max: 8.642 ms
  frames > 16.67 ms (1 frame @60fps): 0

== combat (playing, natural spawn) ==
  frames: 600  mean/frame: 1.145 ms  median: 1.047 ms  p95: 2.003 ms  p99: 4.733 ms  max: 7.668 ms
  frames > 16.67 ms (1 frame @60fps): 0

== sustained repeated runs (cycles) ==
  cycles: 15
  cycle mean/med/max (ms): 21.285 / 21.038 / 26.607
  heap growth first->last (MB): -0.01  (no monotonic growth; heap stays ~58-76 MB)
  mem heapUsed final (MB): 70.83
  mem rss final (MB): 155.00
  state after sustained runs: playing
```

### Latest main — commit `88b6982` (parent of the feature branch)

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
  heap growth first->last (MB): -0.06  (no monotonic growth; heap stays ~58-74 MB)
  mem heapUsed final (MB): 73.17
  mem rss final (MB): 158.96
  state after sustained runs: playing
```

## Comparison (headless proxy — treat as indicative only)

Single representative runs; jsdom + V8 GC timing makes per-run heap and
boot numbers vary somewhat between runs, so deltas below are directional, not
guaranteed. Browser metrics remain NOT MEASURABLE.

| Metric | Main | Candidate | Delta |
|--------|------|-----------|-------|
| Boot (ms) | 397.87 | 356.13 | −10.5% |
| Menu mean/frame (ms) | 0.374 | 0.342 | −8.6% |
| Combat mean/frame (ms) | 1.113 | 1.145 | +2.9% |
| Combat p99/frame (ms) | 6.756 | 4.733 | −29.9% |
| Combat max/frame (ms) | 8.610 | 7.668 | −10.9% |
| W3 cycle mean (ms) | 22.011 | 21.285 | −3.3% |
| Heap final (MB) | 73.17 | 70.83 | −3.2% |
| Frames > 16.67 ms | 0 | 0 | — |

Interpretation: within the noise of a headless proxy, boot and menu render are
marginally faster on the candidate, combat p99/max frame cost is lower, and
heap behavior shows no monotonic growth on either branch. The combat mean is
essentially unchanged (+2.9%, below proxy noise). **No optimization claim is
made** — these differences are small and the measurement is not a browser.

## NOT MEASURABLE (deferred to CI / real devices)

- Browser FPS (Chromium / Firefox / WebKit) — Playwright E2E runs on GitHub
  Actions but does not expose frame-timing assertions in this release.
- Paint/layout/composite cost, input latency, first-contentful-paint.
- Physical iOS/Android device behavior (touch feel, viewport resize, notch).
- Battery / thermal impact.

See `docs/TESTING.md` for the full browser/device matrix and what was run vs
marked NOT RUN.
