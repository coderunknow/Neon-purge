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

## Verdict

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

## Profile (jsdom, 1500 combat frames, CPU profiler)

GC 10.2 % · `render` 5.0 % · `glow` 2.6 % · `drawMenuSky` 2.5 % (menu) · `update` ~3.5 % combined ·
jsdom internals the rest. No single dominant game hotspot. Glow sprite cache: **0.04**
canvas allocations per combat frame (no thrash). A macro-optimization would need
browser-level measurement, which is not available in this sandbox.

## Reproduce

```bash
npm run bench:check                                                         # CI gate vs benchmarks/baseline.json
git show e3d238a:index.html > /tmp/baseline.html
node scripts/bench.js --ab /tmp/baseline.html index.html --repeat 5 \
  --commit e3d238ae9ad64f90f75c88fa20f83ca47c724d6b --json /tmp/ab.json
```
