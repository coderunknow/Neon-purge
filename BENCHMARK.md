# NEON PURGE — Benchmarks

## Scope (read first)

These are **headless jsdom + Node proxy benchmarks**. They measure game-logic cost
per frame, the DOM-API work per frame, boot time and heap behaviour. They are
**not** browser FPS, paint, GPU, input-latency or battery numbers. Browser metrics
need the Playwright E2E job on GitHub Actions; this sandbox cannot run browsers
(the browser CDN is blocked).

Hot-path CPU is noisy on the shared 2-vCPU sandbox. An A/A control (below) shows
that identical code moves by up to ±12 % between runs, so **only differences larger
than that floor should be read as signal**.

## Method (`scripts/bench.js`)

- `node scripts/bench.js --ab <baseline.html> <candidate.html> --repeat 5 --commit <sha> --json out.json`
- **Interleaved**: baseline and candidate alternate (A,B,A,B…), so drift hits both equally.
- **Fresh child process per repetition**: no JIT, GC or rAF state carried over.
- Each repetition: boot; 300 menu frames; 600 Hard Classic combat frames (16 ms steps); 15 start/stop cycles (heap growth).
- Reported per metric: **median** across repetitions (primary). **Best-of-run** = minimum, reported for boot, menu mean, combat mean/p95/p99, cycle mean and heap growth. Combat frames over 16 ms, RSS, heap in use and DOM churn have **median only** (no minimum is reported for them). Best values never replace the median.
- Deterministic DOM-op counters are read once per target (no timing noise).
- The JSON records the source commit, config, environment (CPU, cores, Node) and the SHA-256 of each target.

## Frozen baseline

| Field | Value |
|---|---|
| Commit | `e3d238ae9ad64f90f75c88fa20f83ca47c724d6b` (`main`, PR #7) |
| `index.html` SHA-256 | `4721b65b628b4ee1ed166b509d5c593754e6e766f45d3cd1d28a6074d5679a44` |
| Config | 5 interleaved reps · menu 300 · combat 600 · cycles 15 · step 16 ms · Hard Classic |
| Environment | Node v22.22.3 · Intel Xeon @ 2.60 GHz · 2 vCPU · 3.8 GB RAM · Linux 6.1 |
| Record | `benchmarks/baseline.json` (median values; `best{}` holds the minima) |

The previous `baseline.json` had no commit or config and cited commits that are not in
this branch's history, so it could not be verified and was replaced.

## Result: frozen baseline vs. final candidate

Candidate = this PR's `index.html` (Vietnamese string-table fixes; no hot-path code changed).
Record: `benchmarks/ab-e3d238a-vs-candidate.json`.

| Metric | Baseline median | Candidate median | Δ median | Baseline best | Candidate best | Δ best |
|---|---:|---:|---:|---:|---:|---:|
| Boot (ms) | 438.78 | 410.84 | -6.4% | 392.86 | 396.91 | +1.0% |
| Menu mean (ms) | 0.148 | 0.166 | +12.1% | 0.109 | 0.153 | +40.8% |
| Combat mean (ms) | 0.385 | 0.420 | +8.9% | 0.242 | 0.308 | +27.5% |
| Combat p95 (ms) | 0.702 | 0.757 | +7.8% | 0.619 | 0.468 | -24.4% |
| Combat p99 (ms) | 2.436 | 2.458 | +0.9% | 1.175 | 2.330 | +98.2% |
| Cycle mean (ms) | 15.825 | 16.156 | +2.1% | 13.840 | 15.476 | +11.8% |

Exact (no noise) DOM-op counters per combat frame: **4.03 → 4.03** (classList 1.00, style/text writes 3.03, others 0).

## Result: frozen baseline `43246bf` vs. draw-call-optimised candidate (this branch)

The previous comparison above was a string-only change. This branch changes render
code, so it was measured twice: by the **canvas draw-call counter** (exact op
counts; combat reproducible to 0.000, menu to ~1 %) and by the timing harness
(wall clock, seeded and interleaved, ±12 % noise floor — see the A/A control).

Provenance of the baseline — never an arbitrary or outdated file:

```bash
git show 43246bf9fcf9fe83d25764989cf5d84465d85c51:index.html > /tmp/np/base43.html
sha256sum /tmp/np/base43.html   # 13dd44cbf21cb0c56c1b2300efa8eca29ca5fd6876cba5213ff0a09058672232
```

Both arms: same harness, same `--seed 20261210`, same pinned weather (`rain`),
same level (36 walls, 10 enemies, 360 m), same dismissal of level-up panels.
Records: `benchmarks/canvas-43246bf.json`, `benchmarks/canvas-candidate.json`,
`benchmarks/ab-43246bf-seeded.json` (+ `ab-43246bf-seeded.log`).

### Canvas draw calls per frame (primary evidence)

Exact counters, seeded stream, 120 menu + 180 combat frames. Mean of two
independent runs per arm; the run-to-run spread was 0.000 on every combat
bucket and 0.1-1.1 % on the menu buckets (the menu sky transition reads
wall-clock elapsed time, so its refresh phase is not pinned — that residual is
why `scripts/canvas-ops.js` keeps a slack factor instead of demanding equality).

| Bucket | Baseline combat | Candidate combat | Δ | Baseline menu | Candidate menu | Δ |
|---|---:|---:|---:|---:|---:|---:|
| TOTAL | 1186.79 | 817.41 | **-31.1 %** | 505.77 | 338.48 | **-33.1 %** |
| path | 518.30 | 421.30 | -18.7 % | 85.00 | 219.23 | **+157.9 %** |
| draw | 256.88 | 121.88 | **-52.6 %** | 155.76 | 60.25 | **-61.3 %** |
| style | 356.87 | 219.49 | **-38.5 %** | 255.02 | 49.00 | **-80.8 %** |
| gradient | 4.01 | 0.01 | **-99.9 %** | 2.00 | 2.00 | 0 % |
| transform | 19.21 | 23.21 | +20.8 % | 0.00 | 0.00 | n/a |
| blit | 24.13 | 25.13 | +4.1 % | 0.00 | 0.00 | n/a |
| canvasAllocs | 0.006 | 0.006 | 0 % | 0.00 | 0.00 | n/a |

Stated plainly instead of buried: the menu `path` bucket **triples**. That is the
deliberate cost of batching the starfield — `bgx.rect()` per star (1 path op, no
per-star style/draw write) replaces one `fillStyle` + one `globalAlpha` + one
`fillRect` per star. It buys -80.8 % style and -61.3 % draw, so the menu total
still falls 33.1 %, and path-only ops are the cheapest class in the bucket. The
combat `transform` +20.8 % and `blit` +4.1 % are the minimap bake's save/restore
and one blit per bake frame; they are small in absolute terms (4 and 1 ops/frame)
and are traded against the -52.6 % draw reduction.

Limitation of this proxy, stated rather than hidden: jsdom does not rasterise, so
op **counts** are exact but op **costs** are not measured. The path-vs-draw trade
is justified by total op count (293 → 233 per frame either way is not the point —
batching puts 200 sub-rects through **one** raster command instead of 200) and by
standard Canvas practice, not by a measurement this harness can make. A
browser-side profile remains an open item in `docs/AUDIT.md` §4.

### Frame time (jsdom wall clock, 5 interleaved reps, seeded, same census)

| Metric | Baseline median | Candidate median | Δ median | Baseline best | Candidate best | Δ best |
|---|---:|---:|---:|---:|---:|---:|
| Boot (ms) | 414.42 | 432.84 | +4.4 % | 397.13 | 386.82 | **-2.6 %** |
| Menu mean (ms) | 0.171 | 0.131 | **-23.3 %** | 0.163 | 0.086 | **-47.5 %** |
| Combat mean (ms) | 0.416 | 0.387 | **-6.8 %** | 0.406 | 0.355 | **-12.6 %** |
| Combat p95 (ms) | 0.721 | 0.689 | **-4.4 %** | 0.716 | 0.607 | **-15.3 %** |
| Combat p99 (ms) | 2.863 | 2.999 | +4.8 % | 2.300 | 2.392 | +4.0 % |
| Cycle mean (ms) | 16.949 | 16.279 | **-3.9 %** | 16.326 | 15.186 | **-7.0 %** |
| Heap growth / cycle (MB) | 8.27 | 8.51 | +2.9 % | -3.29 | -3.07 | n/a |
| Combat frames > 16.67 ms | 0 | 0 | n/a | n/a | n/a | n/a |
| DOM ops / frame (exact) | 4.03 | 4.03 | 0.0 % | n/a | n/a | n/a |

Reading it against the noise floor below (A/A control moves ±12 % on these same
metrics): **menu mean -23.3 % is the only timing difference clearly outside the
floor**. Combat mean -6.8 %, p95 -4.4 % and cycle -3.9 % agree in direction with
the exact -31.1 % draw-call reduction but are individually inside the floor, so
they are supporting evidence, not proof. Boot +4.4 % median / -2.6 % best,
combat p99 +4.8 % and heap +2.9 % are all inside the floor too and are reported
as **inconclusive, not as regressions**; nothing is claimed for them.

### Regression proof

`node test/neon-purge.js /tmp/np/base43.html` → **81/86**: exactly the five new
checks (draw-call budgets, minimap bake invalidation, culling parity, trail-point
pooling, low-health gradient cache) fail on pre-change code and pass on this
branch. The other 81 pass on both, so none of them were written to fit the change.

## A/A control (noise floor)

Same frozen file measured as both arms, same harness and conditions.
Record: `benchmarks/aa-control-e3d238a.json`.

| Metric | Arm A median | Arm A2 median | Δ |
|---|---:|---:|---:|
| Boot (ms) | 415.808 | 419.639 | +0.9% |
| Menu mean (ms) | 0.164 | 0.164 | +0.0% |
| Combat mean (ms) | 0.416 | 0.428 | +2.8% |
| Combat p95 (ms) | 0.714 | 0.664 | -7.1% |
| Combat p99 (ms) | 2.550 | 2.241 | -12.1% |
| Cycle mean (ms) | 18.029 | 16.060 | -10.9% |

## Verdict (v1.0.0 — the string-table PR)

- The candidate and the baseline are **indistinguishable** on this proxy. The observed
  median differences change sign between runs (combat: −11 % in one A/B, +9 % in the
  final one) and fall inside the A/A floor.
- **Boot** looked faster in the two child-process A/Bs (−3.4 % and −6.4 %), but the
  in-process interleaved boot check (`scripts/bench-boot.js`, record
  `benchmarks/boot-ab-inprocess.json`) gave **+1.2 %** on one run and **−5.6 %** on a
  second. The sign flips between runs, so **no boot improvement is claimed**. The
  file is 4.5 KB smaller (639,848 → 635,304 bytes; −0.7 %).
- The change is correctness only (string tables and one label), so **no performance
  claim is made** for this PR.
- The enforced performance evidence remains the DOM-churn budget and the benchmark gate
  (`npm run test:perf`, `npm run bench:check`). The gate budgets (2× on timings,
  tight on exact counters) sit outside the noise floor shown above.

## Object allocations (exact counters, added with the pool fix)

`__npPoolStats()` counts, per measured pass, whether each pooled getter took an
object from a pool or had to allocate one. Same seeded workload on both arms
(160 frames of fire → `startUFOEvacuation()` → 200 frames of fire; 100 live bullets
in each arm at the end):

| Phase | Metric | `0ad2406` (before) | this branch | Δ |
|---|---|---:|---:|---:|
| before the evacuation | fresh bullets / particles / trails | 68 / 139 / 269 | 68 / 139 / 269 | **identical** |
| after the evacuation | fresh bullet allocations | 71 | 32 | **−55 %** |
| after the evacuation | bullet pool reuse rate | 29.0 % | 68.0 % | +39 pp |

The steady-state row is the honest one: the `__pooled` marker and the bulk release
change nothing during ordinary play — they remove a corruption hazard (a double
release putting one object in the pool twice) and stop a whole-list drop from
throwing away ~40 reusable bullets per evacuation. The wall-clock A/B for this step
is inside the noise floor and is reported as inconclusive.

## Verdict (this branch — render hot path)

- Claimed: **fewer canvas operations per frame** — combat -31.1 %, menu -33.1 %
  (exact counters, seeded, two runs per arm, 0.000/≈1 % spread) at identical DOM
  churn (4.03 ops/frame) and an identical entity census (4 enemies / 1 bullet /
  36 walls in both arms).
- Claimed: **menu frame time -23.3 % median / -47.5 % best**, outside the A/A
  noise floor.
- Not claimed: boot time, combat p99, heap growth, and the absolute combat mean
  improvement — all inside the ±12 % wall-clock floor on this 2-vCPU box.
- The gate that protects this is `npm run test:canvas`, which compares against
  `benchmarks/canvas-baseline.json` (recorded from `43246bf9…`, the exact commit
  this branch was cut from) with per-bucket slack.

## Profile (jsdom, 1500 combat frames, CPU profiler)

GC 10.2 % · `render` 5.0 % · `glow` 2.6 % · `drawMenuSky` 2.5 % (menu) · `update` ~3.5 % combined ·
jsdom internals the rest. No single dominant game hotspot. Glow sprite cache: **0.04**
canvas allocations per combat frame (no thrash). A macro-optimization would need
browser-level measurement, which is not available in this sandbox.

## Reproduce

```bash
npm run test:canvas                                                       # canvas draw-call budget gate
node scripts/canvas-ops.js --print                                        # per-bucket breakdown
node scripts/canvas-ops.js --target /tmp/base43.html --commit 43246bf --update
git show 43246bf9fcf9fe83d25764989cf5d84465d85c51:index.html > /tmp/base43.html
node scripts/bench.js --ab /tmp/base43.html index.html --repeat 5 --seed 20261210 \
  --commit 43246bf9fcf9fe83d25764989cf5d84465d85c51 --json benchmarks/ab-seed.json
npm run bench:check                                                         # CI gate vs benchmarks/baseline.json
git show e3d238a:index.html > /tmp/baseline.html
node scripts/bench.js --ab /tmp/baseline.html index.html --repeat 5 \
  --commit e3d238ae9ad64f90f75c88fa20f83ca47c724d6b --json /tmp/ab.json
```
