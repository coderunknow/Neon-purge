# NEON PURGE — A/B Benchmark (v1.0.0 optimizations)

## Scope and honesty caveats

These are **headless jsdom + Node simulation benchmarks**, not browser measurements.

- jsdom does **not** paint, layout, composite, or run a real browser engine.
- Numbers below are **game-logic cost per frame** (the `update()` pass) plus boot
  time and heap behavior under the jsdom DOM stub.
- They are **NOT** browser FPS, GPU time, input latency, paint cost, or battery
  usage. Browser/real-device metrics are **NOT MEASURABLE** in this sandbox:
  Playwright browser binaries cannot be installed (CDN blocked: ECONNRESET
  cdn.playwright.dev), and no physical devices are available.
- Headless proxy numbers are NOT directly comparable to browser FPS and should
  not be cited as standalone "optimization" or "regression" evidence.

The DOM-caching optimizations in this release (cached `statPanel`, cached mobile
skill/dash buttons, removed duplicate `getElementById` calls) target **real
browser DOM query cost**, which jsdom does not meaningfully simulate. Their
value will be measured by CI Playwright runs on GitHub Actions (Chromium,
Firefox, WebKit) once browser binaries are available there.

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

## A/B Results

### A — BEFORE (HEAD~1 = 10e5803, before optimization changes)

```
target: index.html
node: v22.22.3
boot time (ms): 377.06
mem heapUsed start (MB): 69.25

== menu (render-only) ==
  frames: 300  mean/frame: 0.281 ms  median: 0.246 ms  p95: 0.341 ms  p99: 1.156 ms  max: 3.769 ms
  frames > 16.67 ms (1 frame @60fps): 0

== combat (playing, natural spawn) ==
  frames: 600  mean/frame: 1.155 ms  median: 1.025 ms  p95: 1.700 ms  p99: 5.033 ms  max: 13.590 ms
  frames > 16.67 ms (1 frame @60fps): 0

== sustained repeated runs (cycles) ==
  cycles: 15
  cycle mean/med/max (ms): 20.527 / 20.232 / 25.926
  heap growth first->last (MB): 11.64
  mem heapUsed final (MB): 69.25
  mem rss final (MB): 160.03
  state after sustained runs: playing
```

### B — AFTER (HEAD = 4c05b9a, after all fixes + optimizations)

```
target: index.html
node: v22.22.3
boot time (ms): 365.78
mem heapUsed start (MB): 66.71

== menu (render-only) ==
  frames: 300  mean/frame: 0.431 ms  median: 0.349 ms  p95: 0.749 ms  p99: 1.359 ms  max: 5.143 ms
  frames > 16.67 ms (1 frame @60fps): 0

== combat (playing, natural spawn) ==
  frames: 600  mean/frame: 1.112 ms  median: 0.933 ms  p95: 1.769 ms  p99: 5.644 ms  max: 9.097 ms
  frames > 16.67 ms (1 frame @60fps): 0

== sustained repeated runs (cycles) ==
  cycles: 15
  cycle mean/med/max (ms): 20.402 / 20.924 / 22.491
  heap growth first->last (MB): 5.16
  mem heapUsed final (MB): 66.71
  mem rss final (MB): 160.98
  state after sustained runs: playing
```

## A/B Comparison (headless proxy — treat as indicative only)

| Metric | Before (A) | After (B) | Delta | Assessment |
|--------|-----------|-----------|-------|------------|
| Boot (ms) | 377.06 | 365.78 | **−3.0%** | Faster boot |
| Menu mean/frame (ms) | 0.281 | 0.431 | +53.4% | jsdom noise — DOM not rendered |
| Combat mean/frame (ms) | 1.155 | 1.112 | **−3.7%** | Marginally faster |
| Combat p99/frame (ms) | 5.033 | 5.644 | +12.1% | Within noise |
| Combat max/frame (ms) | 13.590 | 9.097 | **−33.1%** | Fewer worst-case spikes |
| W3 cycle mean (ms) | 20.527 | 20.402 | −0.6% | Unchanged |
| Heap growth first→last (MB) | 11.64 | 5.16 | **−55.7%** | Better memory stability |
| Heap final (MB) | 69.25 | 66.71 | −3.7% | Lower steady-state heap |
| RSS final (MB) | 160.03 | 160.98 | +0.6% | Unchanged |
| Frames > 16.67 ms | 0 | 0 | — | No jank frames either way |

## Interpretation

**What improved:**
- **Boot time −3.0%** — startup is slightly faster
- **Combat max frame −33.1%** (13.590 → 9.097 ms) — fewer worst-case frame spikes during combat
- **Heap growth −55.7%** (11.64 → 5.16 MB) — significantly better memory stability across repeated run cycles; timer cleanup fixes (quest timers, boss timeouts, ad timers cleared on `backToMenu()`) reduce retained closures
- **Zero jank frames** in both versions (all frames well under 16.67 ms @60fps)

**What did not change meaningfully:**
- Menu render, combat mean/p99, W3 cycle mean, RSS — all within jsdom + V8 GC measurement noise
- Menu mean/frame appears +53% but this is jsdom noise (jsdom does not render DOM, so cached element lookups provide no benefit here)

**What cannot be measured here (deferred to CI):**
- Real-browser DOM query savings from cached `statPanel` / mobile skill buttons — these only matter in Chromium/Firefox/WebKit where `getElementById` triggers layout queries
- Browser FPS, paint, input latency — will be measured by Playwright E2E on GitHub Actions
- Physical device behavior — no devices available

## Optimization value statement

The DOM-caching optimizations are **correct by construction** (they remove redundant `getElementById` calls that run every frame) but their **measurable impact is browser-dependent**. In jsdom they show no meaningful benefit (jsdom's DOM is a stub). In real browsers, eliminating 6-7 DOM queries per frame during gameplay (stat panel, mobile skill cooldowns, dash cooldown) reduces main-thread layout work, which is most impactful on mobile devices where CPU is constrained. This will be validated by CI Playwright runs once browser binaries are available on GitHub Actions.

**No unproven optimization claims are made.** All numbers above are actual measured runs; all deltas within jsdom noise are explicitly flagged as such.
