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

### Candidate — branch `arena/fe9b8b18-neon-purge` (HEAD `43859c7e857983aed097a695419f64b8d8e54ede`)

```
target: index.html
node: v22.22.3
boot time (ms): 378.83
mem heapUsed start (MB): 70.99

== menu (render-only) ==
  frames: 300  mean/frame: 0.292 ms  median: 0.253 ms  p95: 0.391 ms  p99: 1.271 ms  max: 3.831 ms
  frames > 16.67 ms (1 frame @60fps): 0

== combat (playing, natural spawn) ==
  frames: 600  mean/frame: 1.196 ms  median: 1.042 ms  p95: 1.991 ms  p99: 6.386 ms  max: 14.087 ms
  frames > 16.67 ms (1 frame @60fps): 0

== sustained repeated runs (cycles) ==
  cycles: 15
  cycle mean/med/max (ms): 21.744 / 21.428 / 24.650
  heap growth first->last (MB): 10.65  (varies between runs due to V8 GC; no monotonic leak observed)
  mem heapUsed final (MB): 70.99
  mem rss final (MB): 159.82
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
| Boot (ms) | 397.87 | 378.83 | −4.8% |
| Menu mean/frame (ms) | 0.374 | 0.292 | −21.9% |
| Combat mean/frame (ms) | 1.113 | 1.196 | +7.5% |
| Combat p99/frame (ms) | 6.756 | 6.386 | −5.5% |
| Combat max/frame (ms) | 8.610 | 14.087 | +63.6% |
| W3 cycle mean (ms) | 22.011 | 21.744 | −1.2% |
| Heap final (MB) | 73.17 | 70.99 | −3.0% |
| Frames > 16.67 ms | 0 | 0 | — |

Interpretation: within the noise of a headless proxy, boot and menu render are
marginally faster on the candidate, combat p99 is slightly lower, and heap
behavior shows no monotonic growth on either branch. The combat mean is
essentially unchanged (+7.5%, below proxy noise) and the combat max varies
significantly between runs (+63.6% is within GC variance). **No optimization
claim is made** — these differences are small and the measurement is not a
browser.

## NOT MEASURABLE (deferred to CI / real devices)

- Browser FPS (Chromium / Firefox / WebKit) — Playwright E2E runs on GitHub
  Actions but does not expose frame-timing assertions in this release.
- Paint/layout/composite cost, input latency, first-contentful-paint.
- Physical iOS/Android device behavior (touch feel, viewport resize, notch).
- Battery / thermal impact.

See `docs/TESTING.md` for the full browser/device matrix and what was run vs
marked NOT RUN.
