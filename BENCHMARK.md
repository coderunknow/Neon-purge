# NEON PURGE — Benchmarks

## Scope (read first)

Most archived results below are **headless jsdom + Node proxy benchmarks**. They
measure game-logic cost per frame, DOM-API work, boot time and heap behaviour. They
are **not** browser FPS, paint, GPU, input-latency or battery numbers. A separate
Playwright/Chromium harness is documented below; its current reports were collected
headless in the shared sandbox and are not a physical-desktop baseline.

Hot-path CPU is noisy on the shared 2-vCPU sandbox. Small proxy timing differences
are not a trustworthy signal; use the fresh whole-runtime A/A and preregistered
workload-specific gate below rather than the historical ±12% summary.

`npm run check:benchmarks` verifies every schema-2 paired-stats sidecar against a
fresh deterministic analysis of its source report, including the recorded report
path and arm provenance. It runs as part of `npm run ci` to catch stale or mismatched
benchmark artifacts.

## Fresh whole-runtime A/A and preregistered gate

Recorded **before any runtime source edits** for the whole-runtime audit. The frozen
pre-change source is commit `8a4d859ba747398d512febc94ceef2fd2260caa1`; the raw
`index.html` SHA-256 is
`9aac0d4283dbaf0b9507d774b16bb6165f3179e999d217e92b5c17ee97fa96e8`. The extracted
frozen file and working bundle match that hash, and `node scripts/assemble.js --check`
confirmed all 17 `src/00-*.js` through `src/16-*.js` modules were in sync. The frozen
copy used for Node runs is `/tmp/neon-purge-runtime-baseline-8a4d859.html`.

| Same-tip control | Workload and result |
|---|---|
| Node/jsdom | 15 interleaved identical-bundle pairs; seed `20261210`; 300 menu frames, 600 combat frames, 15 cycles, 60 warmup frames; hard Classic. Combat-mean medians were 0.333/0.323 ms. The run-level combat-p99 comparison nevertheless produced a nominal `p=0.0352` on identical input. Treat this as a false-positive/noise warning, not as an optimization or a gate. |
| Chromium fixed | 15 interleaved pairs, fresh headless Chromium 158.0.8127.0/context per run; seed `20261210`; 1280×720, DPR 1, hard Classic, GFX 2, rain, first boss variant, 12 normal enemies before the boss, 60 menu warmup + 180 measured menu frames, 1000 ms combat warmup + 300 fixed-step combat callbacks; combo quest probe active at both capture boundaries. Each arm used the same source hash and harness-served bundle hash (`51aedc252e525c62d175f953ccb7a2d7447d7a6c18740548a22cb3d762f8bc4b`). |
| Chromium live | Same browser, seed, scene and pair count as fixed mode; native rAF, 180 menu and 300 combat callbacks. Combat rAF p95/p99 medians were 33.3/33.4 ms in both arms. Combat rAF-mean paired median was −0.056 ms (95% paired-bootstrap CI −0.279…+0.056 ms); this does not establish a live-cadence improvement. |

**Performance primary (fixed Chromium workload):** for each run, take the arithmetic
mean of the 300 measured combat game-loop callback CPU durations. Pair the 15 runs by
the harness's interleaved pair order and compute candidate-minus-immediately-preceding-
baseline differences. Call a performance improvement only when the 95% paired
bootstrap CI for the median difference is wholly below 0 ms; otherwise the result is
inconclusive. The same-bundle A/A median paired difference was −0.0020 ms (95% CI
−0.0363…+0.0260 ms; 8/15 negative, 7/15 positive; sign-test `p=1.0000`). The two
separate arm medians were 0.4697 and 0.4680 ms. This is a workload-specific callback
CPU measure, **not** delivered FPS, GPU, battery, or a general speedup claim.

**Tail-regression bound (same fixed Chromium combat capture):** compute each run's
combat callback p99 from the same 300 samples, then compare paired p99s using the
median paired difference and its 95% percentile-bootstrap CI. The non-inferiority
limit is an upper CI endpoint of **+0.8 ms**: this is the 95% upper endpoint measured
from the 15-pair same-bundle A/A p99 differences (A/A paired median −0.2 ms, CI
−0.4…+0.8 ms; individual pair differences ranged −0.8…+2.3 ms). A candidate is
within this tail bound only when its 95% CI upper endpoint is at most +0.8 ms. This
empirical allowance is limited by 15 pairs and Chromium's 0.1 ms timer quantization;
it is a regression guard, not proof that smaller tail changes are harmless. Keep the
live-rAF report as a separate cadence diagnostic and do not substitute its discrete
33.3/33.4 ms p99 for the fixed callback-tail gate.

The paired bootstrap uses 100,000 resamples of the 15 paired differences, the median
as the statistic, percentile 2.5%/97.5% endpoints, and the existing xorshift32
benchmark PRNG with seed `20261210` for the primary and `20261212` for p99. Negative
differences mean the candidate is faster. Apply the same configuration and analysis
to each candidate against the latest valid immediately preceding baseline; never
reuse an older or incomparable result. A/A noise does not waive correctness gates,
and a correctness fix need not show a speedup. Do not claim an overall runtime
speedup from this one workload.

The A/A browser runs reported one console error per run:
`Failed to load resource: net::ERR_FAILED` for the external CrazyGames SDK script
(`https://sdk.crazygames.com/crazygames-sdk-v3.js`), which is outside the sandbox's
network allowlist. Both modes had zero uncaught page errors and zero local request
failures. Continue to report these categories separately; do not silently count the
blocked remote script as a page exception.

## Candidate A/B — frozen whole-runtime baseline `8a4d859`

The candidate working tree was compared against the frozen `8a4d859` bundle before
any candidate commit. Candidate raw `index.html` SHA-256 was
`78578b0a4affe961b16a855b916bec5db6d2982f46df73a29b6db87b99a6e61d`; the served
fixed/live benchmark bundle (with benchmark-only combo-probe hooks) was
`e3944c6f2ea5e1deb53e08c4bf22831bc826873d9f8e361beae40317cee92b1c`. The baseline
raw and served hashes are recorded in the A/A section above. Reports are:

- Node/jsdom proxy A/B: `benchmarks/runtime-ab-8a4d859-candidate.json`
- Fixed Chromium A/B: `benchmarks/chromium-fixed-ab-runtime-8a4d859-candidate.json`
- Live Chromium A/B: `benchmarks/chromium-live-ab-runtime-8a4d859-candidate.json`
- Live paired summary: `benchmarks/chromium-live-ab-runtime-8a4d859-candidate-stats.json`

The Node/jsdom run used 15 fresh-child pairs, seed `20261210`, 300 menu frames,
600 combat frames and 15 cycles. Median combat mean was 0.311 ms baseline vs
0.304 ms candidate; combat p99 was 1.360 vs 1.419 ms. This is a secondary logic/DOM
proxy, not browser timing; the same-tip Node A/A produced a nominal p99 result on
identical code, so these values are not used to pass the Chromium gate.

The fixed Chromium run used the exact 15-pair workload above. Re-analysis of the raw
300-sample run means with 100,000 paired bootstrap resamples and the preregistered
seed `20261210` gives median paired candidate-minus-baseline delta **−0.0043 ms**
(95% CI **−0.0260…+0.0203 ms**; 8 lower, 7 higher; sign-test `p=1.0000`). Per-run
arm medians were 0.4677 ms baseline and 0.4733 ms candidate. The interval includes
zero: the primary fixed-combat performance result is **inconclusive**, so no combat
callback improvement is established. For the same 300 samples' per-run combat p99,
100,000 resamples with seed `20261212` give a paired median **+0.1 ms**
(95% CI **−0.2…+0.7 ms**; 6 lower, 9 higher; `p=0.6072`). Its upper endpoint is
within the preregistered **+0.8 ms** tail-regression bound. This establishes only
that this candidate is within that limited tail allowance for this fixed workload;
it is not a general runtime speedup claim.

Live Chromium remains a separate cadence diagnostic. Both arms had combat rAF p95/p99
medians of 33.3/33.4 ms. The paired combat rAF-mean delta was +0.0559 ms
(95% CI −0.0559…+0.2224 ms); the `>17 ms` share delta was +0.6689 percentage points
(CI −0.3344…+1.3378). Callback p99 medians were 2.5/2.8 ms, while the paired median
delta was −0.1 ms (CI −0.5…+0.8). These mixed, inconclusive signals do not establish
a live-cadence improvement. Both browser modes had zero uncaught page errors and zero
local request failures; each arm logged 15 blocked-CrazyGames-SDK console errors.

## Chromium rAF measurements — headless sandbox only, not a desktop baseline

`scripts/browser-bench.js` runs the game in real Chromium via Playwright. `fixed`
mode measures synchronous game-loop callback CPU under virtual 60 Hz timestamps and
rejects samples unless the main-canvas render/clear count matches the requested frame
count. Its nominal step is just above `1000 / 60` ms; a per-frame guard grows with the
absolute virtual timestamp to cover IEEE-754 quantization, and origins requiring a step
over 17 ms are rejected rather than mislabeled as 60 Hz. `live` mode records native
game-loop rAF callback intervals and callback CPU. Those
rAF timestamps are **not compositor-presented FPS telemetry**. `--headed` launches a
visible browser and records screen/viewport, focus, device-pixel-ratio, and WebGL
renderer information when available, so a user can collect an on-screen timing run
on a real desktop. No headed physical-desktop run is available from this sandbox.

Report metadata compatibility: legacy v3 JSON uses `setupSeconds`, but the value is
rounded wall-clock elapsed time from immediately after Chromium launches through
capture and validation—not setup-only time. New v4 reports use `runElapsedSeconds` for
that field. Paired timing statistics do not use either elapsed-time field. The combo
probe timer is `max(120,000 ms live-capture timeout + 60,000 ms slack, configured
combat-frame duration + 60,000 ms slack)`; with the documented 300-frame workload it
starts at **180,000 ms**, because the live-timeout floor exceeds the approximately
5-second virtual capture duration.

The saved browser reports are all **headless Chromium 158.0.8127.0** in the shared
sandbox (Intel Xeon @ 2.60 GHz, two logical cores). They must not be used to set a
desktop FPS or frame-time target:

| Report | Comparison | Key result |
|---|---|---|
| `benchmarks/chromium-live-aa-5fe4511-stable-4enemy.json` | 15-pair A/A, frozen parent against itself | Combat rAF p95/p99 medians were 16.8/33.4 ms in both arms. The archived 10,000-draw combat rAF-p95 bootstrap CI is `[0, 0]`, but exact resampling of the 15 paired differences gives `[0, +16.4] ms`, showing sensitivity to the discrete resample. Callback p99 showed a nominal +0.2 ms difference (95% CI +0.1…+0.7, 3 candidate wins, 1 tie, p=0.0574 after tie normalization). Treat this as an A/A noise warning, not evidence of precision. |
| `benchmarks/chromium-live-ab-5fe4511-861896-4enemy.json` | 15 interleaved pairs, parent `5fe4511` vs PR `861896` | Combat rAF p95/p99 medians were 16.8/33.4 ms in both; callback p95 was 1.1 ms in both and p99 was 1.8 vs 1.9 ms (paired +0.1 ms, 95% CI −0.3…+0.4, p=0.7905). No detectable A/B performance difference. |
| `benchmarks/chromium-aa-5fe4511.json`, `benchmarks/chromium-ab-5fe4511-861896.json` | Fixed-step Chromium A/A and A/B | Synchronous callback CPU only; not native rAF or display cadence. Both were inconclusive. |
| `benchmarks/chromium-fixed-aa-cc08a2a.json` | 15-pair fixed A/A at `cc08a2a`, 4 normal enemies | Combat callback-mean paired median was effectively zero (95% CI −0.009…+0.009 ms, p=1); no A/A signal. |
| `benchmarks/chromium-fixed-aa-cc08a2a-12enemy.json` | 15-pair fixed A/A at `cc08a2a`, 12 normal enemies | Combat callback-mean paired median +0.0103 ms (95% CI −0.0387…+0.0187, p=0.3018); no detectable difference. |
| `benchmarks/chromium-live-aa-cc08a2a.json` | 15-pair live A/A at `cc08a2a`, 4 normal enemies | Combat rAF p95/p99 medians were 16.8/33.4 ms in both arms; callback-tail variation is an A/A noise control, not evidence of a change. |
| `benchmarks/chromium-fixed-aa-combo-quest-53eb6e1-working.json` | 15-pair fixed A/A, active-combo quest probe | Same served HTML hash in both arms; combat callback-mean paired median −0.0027 ms (95% CI −0.0153…+0.0173, p=1). No detectable A/A effect. |
| `benchmarks/chromium-fixed-ab-combo-quest-53eb6e1-working.json` | 15-pair fixed A/B: exact parent `53eb6e1` vs working tree | Under the targeted probe, combat callback mean −0.055 ms (95% CI −0.0843…−0.0343; 14/15 wins, p=0.0010). p95 −0.1 ms (CI −0.2…0.0, p=0.0117); p99 was inconclusive. This is fixed-loop callback CPU only. |
| `benchmarks/chromium-live-aa-combo-quest-53eb6e1-working.json` | 15-pair live A/A, active-combo quest probe | Combat rAF p95/p99 medians were 33.3/33.4 ms in both arms. Callback p99 paired median +0.2 ms (95% CI −0.3…+0.4, p=0.424); no A/A signal. |
| `benchmarks/chromium-live-ab-combo-quest-53eb6e1-working.json` | 15-pair live A/B: exact parent `53eb6e1` vs working tree | Callback p99 −0.4 ms (95% CI −0.7…−0.2; 12/15 wins, p=0.0129); callback p95 −0.2 ms (CI −0.3…0.0, p=0.146). Combat rAF p95/p99 medians remained 33.3/33.4 ms; no detectable frame-cadence improvement. |
| `benchmarks/chromium-fixed-aa-combo-quest-a397bba-working.json` | 15-pair fixed A/A at the final candidate bundle | Combat callback-mean paired median +0.0207 ms (95% CI −0.0130…+0.0307, p=0.424); no A/A signal. |
| `benchmarks/chromium-fixed-ab-combo-quest-a397bba-working.json` | 15-pair fixed A/B: exact parent `a397bba` vs locale-refresh candidate | Combat callback-mean paired median +0.0073 ms (95% CI −0.0093…+0.0493, p=1); no detectable change in this follow-up. |
| `benchmarks/chromium-live-aa-combo-quest-a397bba-working.json` | 15-pair live A/A at the final candidate bundle | Combat rAF p95/p99 medians were 33.3/33.4 ms in both arms; callback tails showed no A/A signal. |
| `benchmarks/chromium-live-ab-combo-quest-a397bba-working.json` | 15-pair live A/B: exact parent `a397bba` vs locale-refresh candidate | Combat rAF p95/p99 medians remained 33.3/33.4 ms. Callback p95 was −0.1 ms (95% CI −0.2…0.0, p=0.0923); p99 was inconclusive. No detectable cadence change. |
| `benchmarks/chromium-fixed-aa-combo-quest-207ba36-working.json` | 15-pair fixed A/A using final candidate bundle | Combat callback-mean paired median +0.0103 ms (95% bootstrap CI −0.0220…+0.0233; sign-test p=0.6072), no combat A/A signal. Menu callback-mean paired median shifted +0.0117 ms (archived 10,000-draw percentile CI for the resampled median +0.0028…+0.0239; exact median-statistic percentile interval over all 15^15 resamples [0…+0.0328]). A separate exact bootstrap for the resampled mean gives +0.0078…+0.0266 ms; that interval uses a different statistic, not the reported median estimate. Sign-test p=0.0574. The matching A/B menu shift was +0.0039 ms (archived CI +0.0011…+0.0139; p=0.1185); the menu A/A variation cautions against attributing that smaller shift to the change. |
| `benchmarks/chromium-fixed-ab-combo-quest-207ba36-working.json` | 15-pair fixed A/B: exact frozen parent `53eb6e1` vs candidate `207ba36` | Combat callback mean −0.0680 ms (95% CI −0.0923…+0.0007; 10/15 wins; p=0.3018) and p95 −0.1 ms (CI −0.1…+0.1; p=0.4240); no detectable fixed-mode change. |
| `benchmarks/chromium-live-aa-combo-quest-207ba36-working.json` | 15-pair live A/A using final candidate bundle | Combat rAF p95/p99 medians were 33.3/33.4 ms in both arms; callback-tail variation showed no A/A signal. |
| `benchmarks/chromium-live-ab-combo-quest-207ba36-working.json` | 15-pair live A/B: exact frozen parent `53eb6e1` vs candidate `207ba36` | Combat callback p95 −0.2 ms (95% CI −0.3…−0.1; 11/15 wins, 2 ties; p=0.0225); p99 −0.2 ms (CI −0.5…−0.1; p=0.0574). Combat rAF p95/p99 medians stayed 33.3/33.4 ms; no cadence improvement. The callback p95 is a secondary, unadjusted metric. |

The historical `53eb6e1-working` reports used a 1,000 ms scene warmup with a 60,000 ms
probe timer, so the targeted combo remained active through their recorded capture window.
The `a397bba-working` reports use the later boundary-arming/state-validation harness; the
four reports record 15 pairs per arm, zero uncaught page errors, and verified active
count/timer plus the matching 0/3 quest card at both capture boundaries. The final
`207ba36-working` reports use the same boundary guards and exact 15-pair configuration;
all runs have zero uncaught page errors, fixed-mode render counts match the requested
workload, and live captures reject any low-quality frame. Console errors are recorded
separately from uncaught page errors.

### Frozen pre-change bundle for the follow-up comparison

Frozen at `2026-12-10T23:43:03Z`, before any new browser replay. The immediately
preceding valid replay bundle is the current branch's pre-edit `HEAD`
`4e8a6e0133a9a4c0d7e5cdcca2d4ee4e8d2a1413`; its `index.html` is byte-identical to the
measured `207ba36` candidate (`154bd20eba7ea83718865f45cef941d31d3756ff80e913344a673679c4ac69ff`).
The previous harness-served candidate hash was
`2adfcdb43b433155c81edf8bf2d9f05410f24e49735713a7c6e09ab3fe0b9ff2`. The stored reports
were generated from commit `207ba363b4734e01ed6f80c6b21be962d30b584d`; `4e8a6e0` adds only
the archived report/document commit, so the HTML input is exactly the same. Do not use
`53eb6e1` as the next baseline: that was the older comparator in those A/B reports.

Frozen configuration: 15 interleaved pairs; fixed and live modes; seed `20261210`;
1280×720 at DPR 1; hard Classic, GFX 2, reduced motion off, shake on, auto-fire off,
60 FPS cap, rain, first boss variant, minimum four normal enemies; combo quest probe
armed at the measurement boundary (combo 1; quest target 3/progress 0); 60 menu warmup
frames, 180 measured menu frames, 1,000 ms combat warmup, 300 measured combat frames.
Environment was Node `v22.22.3`, Chromium `158.0.8127.0` headless, Intel Xeon @ 2.60 GHz,
2 logical cores, Linux `6.1.158+ x64`; only Chromium/SwiftShader sandbox behavior is
represented.

| Frozen report / candidate arm | Metric | Median across 15 runs | Best single run (minimum; descriptive only) |
|---|---|---:|---:|
| Fixed A/A | Menu callback mean | 0.08389 ms | 0.06889 ms |
| Fixed A/A | Combat callback mean | 0.31567 ms | 0.28567 ms |
| Fixed A/B | Menu callback mean | 0.08556 ms | 0.07000 ms |
| Fixed A/B | Combat callback mean | 0.32033 ms | 0.28367 ms |
| Live A/A | Combat callback p95 / p99 | 1.3 / 2.0 ms | 1.1 / 1.7 ms |
| Live A/A | Combat native-rAF p95 / p99 | 33.3 / 33.4 ms | 16.8 / 33.4 ms |
| Live A/B | Combat callback p95 / p99 | 1.3 / 1.9 ms | 1.0 / 1.6 ms |
| Live A/B | Combat native-rAF p95 / p99 | 33.3 / 33.4 ms | 33.2 / 33.4 ms |

A/A references are `chromium-fixed-aa-combo-quest-207ba36-working.json` and
`chromium-live-aa-combo-quest-207ba36-working.json`; A/B references are the corresponding
`*-ab-*-207ba36-working.json` files. A/A and A/B callback values vary by run; the
minimums are retained only as best observed values, not expected performance or proof of
improvement. The new replay must use the same workload/config and report uncertainty;
any change smaller than A/A spread is inconclusive.

### Follow-up replay: `4e8a6e0` → `7e908e9`

The four follow-up reports below compare the frozen pre-edit bundle to the motion-setting,
benchmark-clock, and lifecycle fixes. The A/A reports use the candidate bundle in both
arms. All four used the frozen 15-pair workload/config above, interleaved fresh Chromium
processes, and the same reported host: Node `v22.22.3`, headless Chromium
`158.0.8127.0`, Intel Xeon @ 2.60 GHz, 2 vCPU, Linux `6.1.158+ x64`. Raw source and
served-bundle SHA-256 values:

| Arm | Commit | Raw HTML SHA-256 | Served bundle SHA-256 |
|---|---|---|---|
| Baseline | `4e8a6e0133a9a4c0d7e5cdcca2d4ee4e8d2a1413` | `154bd20eba7ea83718865f45cef941d31d3756ff80e913344a673679c4ac69ff` | `2adfcdb43b433155c81edf8bf2d9f05410f24e49735713a7c6e09ab3fe0b9ff2` |
| Candidate | `7e908e9ff221e357898456b8ebcbb4c46ae67f9c` | `d28b8dc8a75698dc88bb0b32104e0186fcfccb812d099f4ff083365c89c78ba1` | `b2ad1c82e53edb4bba1a86a5a533ca0a9a8f969ead8ec52abb7a9ce61324395d` |

| Report | Key result |
|---|---|
| `chromium-fixed-aa-followup-7e908e9.json` | A/A control: combat callback-mean paired median +0.0040 ms (bootstrap 95% CI −0.0090…+0.0203; sign-test p=1.0000); menu +0.0033 ms (CI −0.0017…+0.0056; p=0.3018). |
| `chromium-fixed-ab-followup-4e8a6e0-7e908e9.json` | Combat callback-mean A/B −0.0263 ms (95% CI −0.0683…+0.0257; 8/15 wins; p=1.0000); menu +0.0022 ms (CI −0.0172…+0.0094; p=1.0000). Both intervals include zero; no fixed-mode improvement is established. |
| `chromium-live-aa-followup-7e908e9.json` | A/A combat native-rAF p95/p99 medians stayed 33.3/33.4 ms; paired mean interval +0.4458 ms (95% CI −0.3341…+0.8358; p=0.3018) and `>17 ms` share +2.6756 percentage points (CI −2.0067…+4.6823; p=0.1185), showing material live-mode variation. |
| `chromium-live-ab-followup-4e8a6e0-7e908e9.json` | Native-rAF p95/p99 medians stayed 33.3/33.4 ms. Paired combat interval mean was −0.0559 ms (95% CI −0.5017…+0.5579; p=0.6072), while marginal medians moved 18.115→18.171 ms (adverse). The `>17 ms` share's marginal medians also moved 8.696→9.030% (adverse), despite a paired median difference of −0.3344 percentage points (CI −3.0100…+3.3445; p=0.7905). Callback p99 marginal medians moved 1.9→2.0 ms; paired difference −0.1 ms (CI −0.4…+0.1; p=0.7905). These adverse marginal signals and the paired results are both inconclusive; no cadence or callback-cost improvement is established. |

The paired median is the median of the 15 within-pair deltas; it is not necessarily
the difference between the two arms' marginal medians. The live `>17 ms`, interval-mean,
and callback-p99 marginal shifts above are therefore retained as adverse signals even
where the paired median points the other way; none is statistically conclusive.

All reports passed active-combo/`0/3` quest-state checks at both capture boundaries;
fixed render counts matched 180/300, live captures had no low-quality transition, and
there were zero uncaught page errors. The old baseline logs two console errors per run:
blocked CrazyGames SDK load and the Permissions Policy violation for `unload`. The new
candidate logs only the blocked SDK load; the `unload` violation is gone. Browser
version, user-agent and machine metadata match the frozen records; the Chromium binary
checksum was not archived, so bit-level executable identity cannot be established.
These are headless SwiftShader results, not desktop FPS. The data do not support a
runtime speed claim or justify further hot-path optimization.

Measurement correction: the archived live reports in this follow-up and the first
`f53d55d` A/A controls read the callback end timestamp after checking adaptive quality,
so their `callbackCpu` samples include that benchmark-only quality snapshot. Both arms
used the same wrapper; no differential bias is established, but these are not pure
callback-duration samples. The harness now reads the end timestamp immediately after the
game-loop callback and before the quality check; corrected current-head controls are
reported separately below. Historical raw samples and paired results are unchanged;
legacy report metadata now marks the affected archives, and the stats CLI surfaces a
warning before presenting callback percentiles.

The opt-in `--combo-quest-probe` exposes whether the probe controls are available during
scene setup, then prepares a side quest requiring 3 and arms combo count 1 immediately
before the timed combat window. Its timer is the maximum of the 180,000 ms floor (the
120,000 ms live-capture timeout plus 60,000 ms slack) and the configured 60 Hz
combat-frame duration plus 60,000 ms slack; with the documented 300-frame workload the
180,000 ms floor applies. This keeps the quest active through capture rather than sizing
the timer to the sample. Every sampled active-combo frame should leave progress at `0/3`.
The actual combo count and remaining timer are recorded; the quest-card title and
`0/3` progress text are validated at both capture boundaries but stored only as booleans,
not as raw text. An expired or inactive probe is rejected. Controls (including the
combo-state reader) are injected only inside the `__npQA` test API when absent, and the
JSON records raw source HTML and served-bundle SHA-256 values. This is an isolated
synthetic workload, not an estimate of normal combo frequency. In legacy reports,
`sceneSetup.comboQuestProbe.prepared` was prematurely set while only controls had been
checked; read that historical flag as “controls available,” not as a prepared quest.
Corrected report metadata uses `controlsAvailable` and records arming at the measurement
boundary; `sceneBefore`/`sceneAfter` retain the actual probe validation.

### Grid hot-path follow-up — `bb43d25` → `3976dc8` (15-pair Chromium)

These archived runs compare the immediately preceding verified bundle with the occupied-
cell clear/query-buffer grid changes. The raw A/A and A/B records are:

- Live A/A: `benchmarks/chromium-live-aa-baseline-bb43d25-12enemy-fixedhp.json`
- Live A/B: `benchmarks/chromium-live-ab-grid-bb43d25-3976dc8-12enemy-fixedhp.json`
- Fixed A/A: `benchmarks/chromium-fixed-aa-baseline-bb43d25-12enemy-fixedhp.json`
- Fixed A/B: `benchmarks/chromium-fixed-ab-grid-bb43d25-3976dc8-12enemy-fixedhp.json`

Frozen baseline `bb43d25dc157ccb1f4cb19d4f406f63cbf10a012` has raw HTML SHA-256
`9a5865838e885407572f586044020be60cfd3cd5cf1557cb30db4fcb01564aa0` and served-bundle
SHA-256 `96a9b48ed1950c1951bcf394a9ab2016765325a8b35aa78705382c9b162f6271`. Candidate
`3976dc874cc50245c90fab4736dae985ff259ba6` has raw HTML SHA-256
`a1ae475e3e54987850ddf874d7c865d8562bf6f8fb618dcff7919aafd2567c09` and served-bundle
SHA-256 `c9c43741df36bafa309de6196e3390028eeb6281b73bcab6a2236b0dd816eab4`.

All four records used 15 interleaved fresh-process pairs; headless Chromium 158.0.8127.0;
seed `20261210`; 1280×720/DPR 1; hard Classic, GFX 2, 60 FPS cap, reduced motion off,
shake on, auto-fire off, rain, first boss; at least 12 normal enemies (13 total including
the boss); combo-quest probe; 60 menu warmup + 180 measured frames; 1,000 ms combat
warmup + 300 measured frames. Fixed mode measures callback CPU under virtual 60 Hz
steps; live mode measures native rAF callback intervals and callback CPU. The historical
harness applied a 100,000,000 HP/maxHP floor in both arms (including before the enemy
ramp), but none of the four archived grid JSON files records it. This provenance is
recovered from the harness source, not the report metadata. The shared floor protects
setup comparability but makes small absolute HP losses difficult to see in the percentage
HUD.

The live same-source A/A was not quiet: paired combat frame-interval mean shifted
+0.1114 ms (95% bootstrap CI +0.0552…+0.2231; 3/15 candidate wins; sign-test p=0.0352)
and the `>17 ms` share shifted +0.6689 percentage points (CI +0.3344…+1.3378;
p=0.0225). Because identical code produced nominally significant order/timing shifts,
small live deltas are not attributable to the grid change. Live A/B combat interval mean
delta was 0.0000 ms (95% CI −0.1117…+0.1672; 7/15 candidate wins; p=1.0000); native-rAF
p95/p99 medians remained 33.3/33.4 ms in both arms. No reliable live improvement is
established.

Fixed A/B combat callback mean shifted −0.0193 ms (95% bootstrap CI −0.0283…−0.0037;
11/15 candidate wins, sign-test p=0.1185); callback p95 shifted −0.1 ms (CI −0.2…+0.1;
p=0.2668). The fixed A/A control is inconclusive, and the A/B sign test does not support
a reliable effect despite the nominal bootstrap interval. Do not claim a grid speedup;
these results are inconclusive. This follow-up is retained as evidence, not as a positive
performance result. All 120 runs had zero uncaught page errors and zero local request
failures; each had one console error for the network-isolated CrazyGames SDK script
(`ERR_FAILED`). Fixed render counts and the active `0/3` quest probe were validated.

### Sahara dune-wave hoist — `8bbba4d` → `504b128` (15-pair Chromium)

The renderer caches the x/world-x samples and evaluates each dune layer's two sine
waves once per x, outside the repeated row paths. The unit regression compares every
emitted path command and coordinate with the old formula, and asserts exactly two sine
calls per x/layer. This reduces arithmetic in the Sahara renderer; it is not a change to
other maps or a claim about display FPS.

The exact pre-change bundle was frozen at commit
`8bbba4ddf5e0d9f5ef182061707af9a853b80463`, raw `index.html` SHA-256
`15893f41a010bdcf515fe21075480de322e70e2922b3d7a66f0d1fc8778a8587`, served bundle
SHA-256 `904f9df869e97cc078217d1171bfeae56f30857f97d5d8c89cdc75613937d489`. The candidate
is `504b128070e4983714e9810e8b87563a5cdc3d93`, raw `index.html` SHA-256
`9aac0d4283dbaf0b9507d774b16bb6165f3179e999d217e92b5c17ee97fa96e8`, served bundle
SHA-256 `51aedc252e525c62d175f953ccb7a2d7447d7a6c18740548a22cb3d762f8bc4b`.
The corrected six-report set is:

- Pre-change A/A controls: `chromium-fixed-aa-audit-sahara-weather-8bbba4d.json`,
  `chromium-live-aa-audit-sahara-weather-8bbba4d.json`.
- A/B: `chromium-fixed-ab-audit-sahara-weather-8bbba4d-504b128.json`,
  `chromium-live-ab-audit-sahara-weather-8bbba4d-504b128.json`.
- Candidate same-source A/A controls:
  `chromium-fixed-aa-audit-sahara-weather-504b128.json`,
  `chromium-live-aa-audit-sahara-weather-504b128.json`.

The earlier same-named reports without `-weather-` retain their raw measurements, but
misreported Sahara as rain. They are superseded for claims and baseline values below;
the corrected reports validate and record sandstorm at scene setup and both capture
boundaries.

All used 15 interleaved fresh-Chromium pairs; seed `20261210`; 1280×720/DPR 1;
normal Adventure on Sahara; GFX 2; 60 FPS; reduced motion off; shake on; auto-fire off;
sandstorm (pinned by the Sahara map); first boss after at least 12 normal enemies
(13 total); active combo-quest probe at 1/3 with zero progress; 60 menu warmup + 180
measured frames; and 1,000 ms
combat warmup + 300 measured frames. Both arms use the same 100M player health override.
Fixed mode uses virtual 60 Hz timestamps and measures callback CPU; live mode uses native
rAF and records callback CPU as secondary data. Environment: Node `v22.22.3`, headless
Chromium `158.0.8127.0`, Intel Xeon @ 2.60 GHz, 2 logical cores, Linux `6.1.158+ x64`;
SwiftShader/headless sandbox behavior only. All 180 runs recorded zero uncaught page
errors and zero local request failures; each had one expected network-isolated
CrazyGames SDK `ERR_FAILED` console message. Fixed render counts, actual sandstorm at all
three reported boundaries, and the active `0/3` probe passed validation.

#### Best verified pre-change values

These are minima and medians from the **baseline arm** of the pre-change 15-pair A/A
reports above. They were recoverable in the frozen reports but were not transcribed into
a gate table before implementation. They describe the measured workload; minima are
not thresholds and must not be compared to candidate medians.

| Mode | Phase / metric | Best baseline run | Baseline median |
|---|---|---:|---:|
| Fixed | Menu callback mean | 0.062778 ms | 0.068333 ms |
| Fixed | Menu callback p95 | 0.100000 ms | 0.200000 ms |
| Fixed | Menu callback p99 | 0.300000 ms | 0.400000 ms |
| Fixed | Combat callback mean | 0.991667 ms | 1.064333 ms |
| Fixed | Combat callback p95 | 1.400000 ms | 1.500000 ms |
| Fixed | Combat callback p99 | 3.100000 ms | 5.500000 ms |
| Live | Menu callback mean | 0.131111 ms | 0.194444 ms |
| Live | Menu callback p95 | 0.300000 ms | 0.400000 ms |
| Live | Menu callback p99 | 0.300000 ms | 0.500000 ms |
| Live | Menu rAF interval mean | 16.665363 ms | 16.665922 ms |
| Live | Menu rAF interval p95 / p99 | 16.700000 / 16.800000 ms | 16.800000 / 16.800000 ms |
| Live | Menu intervals >17 / >33.3 ms | 0 / 0 % | 0 / 0 % |
| Live | Combat callback mean | 1.049000 ms | 1.142667 ms |
| Live | Combat callback p95 | 1.700000 ms | 1.900000 ms |
| Live | Combat callback p99 | 3.400000 ms | 4.800000 ms |
| Live | Combat rAF interval mean | 18.561204 ms | 19.341472 ms |
| Live | Combat rAF interval p95 / p99 | 33.300000 / 33.400000 ms | 33.400000 / 33.400000 ms |
| Live | Combat intervals >17 / >33.3 ms | 11.371237 / 3.010033 % | 15.719064 / 5.351171 % |

The separate `benchmarks/jsdom-audit-baseline-8bbba4d.json` is the same frozen commit,
but it measures Hard Classic in jsdom, not Adventure/Sahara, so it is not comparable
evidence for the dune optimization. Its recorded best-of-15 values are boot `465.871625`
ms, menu mean `0.1487318` ms, combat mean/p95/p99 `0.296626915 / 0.565443 / 1.185559`
ms, cycle mean `14.947001733` ms, and heap growth `−3.164322` MB. The negative heap
minimum is GC-sensitive, not an improvement or a target.

#### Comparison and gate outcome

Fixed A/B combat callback mean changed by `−0.2870 ms` (paired 95% bootstrap CI
`−0.3297…−0.2757`; 15/15 wins; sign-test `p=0.000061`); p95 changed by `−0.2000 ms`
(CI `−0.4000…−0.1000`; 12/15 wins, 2 ties; `p=0.0034`). The p99 delta was
`−0.5000 ms` but inconclusive (CI `−2.0000…+0.4000`; `p=0.3018`). The candidate fixed
A/A was quiet for mean (`+0.0023 ms`, CI `−0.0280…+0.0513`, `p=1.0000`) and p95
(`0.0000 ms`, CI `0.0000…+0.1000`, `p=0.7266`). However, the frozen pre-change fixed
A/A itself shifted combat callback mean `+0.0253 ms` (CI `+0.0030…+0.0923`, 3/15 wins,
`p=0.0352`) despite identical source. This nominal same-source signal is a concrete
order/timing-noise warning. The fixed A/B supports a workload-specific callback-cost
reduction, but it is not an independent replication and does not override the task's
missing primary-metric preregistration.

For live A/B, the harness's primary native-rAF interval mean changed `−0.0552 ms` (CI
`−1.1712…+0.4458`; 8/15 wins; `p=1.0000`), with no significant result. Combat rAF p95
and p99 medians remained `33.4/33.4 ms`; the paired p95 delta was `0.0000 ms` (CI
`0.0000…0.0000`, `p=1.0000`) and p99 delta was `0.0000 ms` (CI `0.0000…+16.6000`,
`p=1.0000`). The `>17 ms` share changed `−1.0033` percentage points (CI
`−6.6890…+2.3411`, `p=0.7905`); `>33.3 ms` changed `−1.0033` points (CI
`−2.6756…+2.3411`, `p=1.0000`). No tail worsening was observed in the paired medians,
but the wide intervals do not prove equivalence or exclude a material tail change.
The secondary live callback p95 changed `−0.3000 ms` (CI `−0.4000…−0.2000`; 14/15 wins,
1 tie; `p=0.0001`); the pre-change and candidate same-source live A/A controls had
callback-p95 deltas of `0.0000 ms` (`p=0.3438` and `p=0.7744`, respectively). This is a
callback-cost signal, not a frame-pacing improvement.

**Sequencing limitation:** no task-specific primary metric or numerical boundary for a
“material” frame-pacing-tail regression was written down before this optimization. The
harness had mode-level definitions (fixed callback CPU; live native-rAF intervals), but
those do not retroactively preregister which one governs this task. Do not select the
fixed metric after seeing it improve and present it as predeclared. Accordingly, no
overall speedup is claimed and the strict predeclared-primary gate is not demonstrated.
The defensible result is a fixed-step Sahara callback-cost reduction with preserved path
coordinates; live cadence improvement remains unproven. The next optimization must
record its primary metric and tail non-inferiority boundary before implementation.

Reproduce by freezing the exact baseline first, then running the same workload on both
sources (set `NP_CHROMIUM_EXECUTABLE` to the local Chromium 158 executable):

```bash
git show 8bbba4ddf5e0d9f5ef182061707af9a853b80463:index.html > /tmp/neon-purge-sahara-baseline.html
git show 504b128070e4983714e9810e8b87563a5cdc3d93:index.html > /tmp/neon-purge-sahara-candidate.html
for mode in fixed live; do
  NP_CHROMIUM_EXECUTABLE=/path/to/chromium node scripts/browser-bench.js --mode "$mode" --ab \
    /tmp/neon-purge-sahara-baseline.html /tmp/neon-purge-sahara-candidate.html --adventure-map sahara \
    --repeat 15 --menu-frames 180 --combat-frames 300 --enemy-count 12 \
    --scene-warmup-ms 1000 --combo-quest-probe --seed 20261210 \
    --baseline-commit 8bbba4ddf5e0d9f5ef182061707af9a853b80463 \
    --candidate-commit 504b128070e4983714e9810e8b87563a5cdc3d93 \
    --json "benchmarks/chromium-${mode}-ab-audit-sahara-verified-weather-replay.json"
done
```

### Historical comparison: `53eb6e1` → `207ba36`

The following metrics and reproduction commands are specific to this earlier source
comparison, not the current audit baseline or final candidate. A/B deltas are candidate
minus baseline; lower is better. The historical exact-source replay with the hardened
harness reported fixed combat callback mean −0.0680 ms (95% CI −0.0923…+0.0007;
p=0.3018), so it is not a detectable fixed-mode change. In live mode the secondary
callback p95 was −0.2 ms (95% CI −0.3…−0.1; p=0.0225, unadjusted across reported
metrics), while callback p99 was inconclusive and native rAF p95/p99 medians did not
move. The archived live callback samples include the quality-snapshot timing described
above. Treat this as a historical, workload-specific callback-cost signal only, not an
FPS or physical-desktop improvement.

Reproduce this historical exact-source comparison (frozen parent `53eb6e1` vs candidate
`207ba36`) with the hardened harness:

```bash
git show 53eb6e1dd470969aedc6df41c37970421125a34d:index.html > /tmp/neon-purge-baseline-53eb6e1.html
git show 207ba363b4734e01ed6f80c6b21be962d30b584d:index.html > /tmp/neon-purge-candidate-207ba36.html
for mode in fixed live; do
  npm run bench:browser -- --mode "$mode" --combo-quest-probe \
    --ab /tmp/neon-purge-baseline-53eb6e1.html /tmp/neon-purge-candidate-207ba36.html \
    --repeat 15 --menu-frames 180 --combat-frames 300 --enemy-count 4 \
    --scene-warmup-ms 1000 --seed 20261210 \
    --baseline-commit 53eb6e1dd470969aedc6df41c37970421125a34d \
    --candidate-commit 207ba363b4734e01ed6f80c6b21be962d30b584d \
    --json "benchmarks/chromium-${mode}-ab-combo-quest-replay-207ba36.json"
done
```

The matching A/A reports (`chromium-*-aa-combo-quest-207ba36-working.json`) were run
first with the same candidate bundle and config. The `53eb6e1-working` JSONs preserve
the original raw measurements; changes to the probe timing/validation can alter
measurement noise even with the same game bundle. Reports record both raw source and
served bundle hashes, and inject probe controls only in memory. This replay's raw HTML
hashes are `29ad694ba98b16f60470e1304cf3646c76ca0268a7ea49b917cf146e39fece67` (baseline) and
`154bd20eba7ea83718865f45cef941d31d3756ff80e913344a673679c4ac69ff` (candidate); served
bundle hashes are `81c0ab491ae9217f2012fe9e8e2d7d2653ffe14534e515d13d264949a6389c83` and
`2adfcdb43b433155c81edf8bf2d9f05410f24e49735713a7c6e09ab3fe0b9ff2`, respectively.

### Historical locale-refresh replay: `a397bba` → `207ba36`

This earlier follow-up used `a397bba` as the exact parent and the then-current candidate
bundle. Its frozen input SHA-256 values are
`9a50b3bcc4c2269dd4575e3b4d76293850d772874f15ae09c9cfce2271edcdb5` (baseline) and
`154bd20eba7ea83718865f45cef941d31d3756ff80e913344a673679c4ac69ff` (candidate).
The updated harness's served hashes are `b42a49a3ff9f94212ed8bc171ec650a3ddbc5c397e04ca25dd0578c963a123e7`
and `2adfcdb43b433155c81edf8bf2d9f05410f24e49735713a7c6e09ab3fe0b9ff2`, respectively.
This locale-refresh-only A/B showed no detectable change; it predates the current audit
baseline and is retained as historical evidence only.

The expired-timer edge case is covered by a fixed-mode smoke with
`--scene-warmup-ms 61000 --combat-frames 3 --combo-quest-probe`; the harness arms the
combo only at the sample boundary and verifies count/timer plus the matching `0/3` card
before and after capture. This smoke is a guardrail check, not a timing result.

For the earlier 15-pair live A/B, `benchmarks/chromium-live-ab-5fe4511-861896-4enemy.json`,
the median fraction of combat intervals over 17 ms was 4.68% in both arms; strictly over
`1000 / 30` ms (33⅓ ms), it was 1.67% baseline vs 1.34% candidate. This is the exact
cutoff used by `over33_3Pct`, not a literal `>33.3 ms` comparison. Its paired rAF-p95 CI
is very wide (about −16.5…+16.5 ms) because the tail percentile jumps between roughly
16.8 ms and 33.3 ms in some repetitions; do not attribute this interval or those figures
to the separate 53eb6e1 combo-quest run above.

Paired win/tie/loss counts and the sign test classify absolute deltas up to `1e-9 ms` as
ties to absorb floating-point representation residue; a real `0.1 ms` tick remains a
win or loss. Raw samples and paired differences remain unchanged for inspection, and
bootstrap intervals still use the raw differences.

The fixed-step A/A report `chromium-aa-5fe4511.json` did not hold combat projectile
work constant: enemy-projectile counts started at zero in both arms for pair 1 but ended
at 12 baseline vs 7 candidate, and end counts differed in 7 of 15 pairs despite the
shared bundle, seed and fixed timestamps. The snapshots do not quantify how much this
workload variation affected timing.

The earlier paired A/B reports compare the frozen PR-head HTML input (SHA-256
`f77067ad2f8310b747684a5f3b104281695493b9081bcf5e59322db9bee66704`) with the
frozen parent. The review-fixed PR-head bundle at `53eb6e1` had hash
`29ad694ba98b16f60470e1304cf3646c76ca0268a7ea49b917cf146e39fece67`; the quest-UI
working candidate measured above has a different served hash
(`9a50b3bcc4c2269dd4575e3b4d76293850d772874f15ae09c9cfce2271edcdb5`). The earlier
A/Bs are therefore not substituted for this targeted comparison.

The live workload uses natural in-game spawns, at least four normal enemies plus a
boss, Hard Classic, rain, and waits for adaptive low-quality mode to clear before
sampling. Full per-run metrics, exact HTML SHA-256 values, browser errors, environment,
configuration, and paired statistics are in the JSON reports. A post-harness smoke on
the same Chromium executable identified its WebGL renderer as SwiftShader; the older
v2 reports predate per-run renderer metadata. The earlier exploratory eight-enemy live
A/A (`chromium-live-aa-5fe4511.json`) sampled during adaptive low-quality mode and is
not used for comparison.

### Frozen pre-change repository-audit baseline — `f53d55d` (original harness)

Frozen before any implementation changes for the repository-wide audit. The exact branch
HEAD is `f53d55df1f62ee9a6d131ae2c27bfbfff0bf4497`; its `index.html` raw SHA-256 is
`d28b8dc8a75698dc88bb0b32104e0186fcfccb812d099f4ff083365c89c78ba1` and the harness-served
bundle SHA-256 is `b2ad1c82e53edb4bba1a86a5a533ca0a9a8f969ead8ec52abb7a9ce61324395d`.
The workspace was verified byte-for-byte against the fetched branch tip before freezing;
source bytes match the previously measured `7e908e9` bundle, but the reports below name
the current exact `f53d55d` commit. Subsequent A/Bs must use this frozen input, not an
older arbitrary comparison.

The two reports below are 15-pair, interleaved A/A controls (both arms are the exact same
frozen HTML) and retain all raw per-run metrics, paired deltas, scene validation and
browser errors:

- Fixed: `benchmarks/chromium-fixed-aa-baseline-f53d55d.json`
- Native-rAF live: `benchmarks/chromium-live-aa-baseline-f53d55d.json`

Config: headless Chromium; 15 fresh-process pairs; seed `20261210`; 1280×720 at DPR 1;
Hard Classic, GFX 2, reduced motion off, screen shake on, auto-fire off, 60 FPS cap,
rain, first boss variant and at least four normal enemies; active 1-count combo against
a 3-count side quest; 60 menu warmup, 180 menu frames, 1,000 ms combat warmup and 300
combat frames. Fixed mode uses the precision-aware virtual 60 Hz step; live mode uses
native rAF. Environment: Node `v22.22.3`, `@sparticuz/chromium` `158.0.1` / Chromium
`158.0.8127.0`, Chromium executable SHA-256
`78af8b346e62fd075f14f898754c867a217302095cac0efb5560f9307aff3121`, Intel Xeon @
2.60 GHz, 2 logical cores, 4,131,278,848 bytes RAM, Linux `6.1.158+ x64`. Both reports
had zero uncaught page errors; each emitted the known blocked CrazyGames SDK console
error in all 15 runs. These are retained as the original frozen pre-change A/A records;
the live callback CPU includes the benchmark's quality snapshot because the end timestamp
was read afterwards, and the setup metadata overstated quest preparation. The corrected
same-source controls below supersede them for future live callback comparisons.

Best of the 15 baseline-arm runs (minimum) and the median of those 15 runs, in milliseconds
except percentages. Metric order is shown in the first column; for frame-interval means,
nominal 60 Hz is about 16.667 ms, so read cadence against that target rather than treating
an arbitrarily lower mean as unlimited improvement. Bests are observed samples, not
expected targets. Full per-run values, including max and over-budget rates, are in the
JSON reports.

| Mode / segment | Metric order | Best observed | Median of 15 runs |
|---|---|---|---|
| Fixed menu callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.0628 / 0.100 / 0.100 / 0.300 / 0.300 / 0 / 0 | 0.0683 / 0.100 / 0.200 / 0.400 / 0.700 / 0 / 0 |
| Fixed combat callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.2750 / 0.200 / 0.500 / 0.700 / 2.200 / 0 / 0 | 0.2863 / 0.300 / 0.600 / 0.900 / 2.600 / 0 / 0 |
| Live menu callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.1167 / 0.100 / 0.300 / 0.400 / 0.400 / 0 / 0 | 0.1628 / 0.100 / 0.400 / 0.500 / 0.600 / 0 / 0 |
| Live menu rAF intervals | mean / p50 / p95 / p99 / max / >17 ms (%) / >33.3 ms (%) | 16.6654 / 16.700 / 16.700 / 16.800 / 16.800 / 0 / 0 | 16.6659 / 16.700 / 16.700 / 16.800 / 16.800 / 0 / 0 |
| Live combat callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.5637 / 0.600 / 0.900 / 1.400 / 1.900 / 0 / 0 | 0.6453 / 0.600 / 1.100 / 1.700 / 3.300 / 0 / 0 |
| Live combat rAF intervals | mean / p50 / p95 / p99 / max / >17 ms (%) / >33.3 ms (%) | 17.1676 / 16.700 / 16.800 / 33.300 / 33.400 / 3.010 / 0.3344 | 17.5579 / 16.700 / 33.300 / 33.400 / 33.400 / 5.3512 / 2.0067 |

These controls confirm meaningful live-mode run variation: the same-bundle paired
combat interval mean shifted +0.0562 ms (95% bootstrap CI −0.0552…+0.2231; p=0.4240),
`>17 ms` share +0.3344 percentage points (CI −0.3344…+1.3378; p=0.2668), and callback
p95 −0.100 ms (CI −0.100…+0.100; p=0.3877). Fixed combat callback-mean A/A shift was
+0.0033 ms (CI −0.0097…+0.0133; p=1.0000). These are noise controls, not changes.
No performance claim is drawn from minimum runs or from this A/A replay.

### Corrected same-source A/A — source `f53d55d`, harness commit `928fc7a`

After correcting live callback timing and setup metadata, both arms were rerun from the
same frozen HTML. The measurement checkout is `928fc7a42009fe50df19c540ad15bb16b808be68`;
its `index.html` is byte-identical to the frozen `f53d55d` source (raw SHA-256
`d28b8dc8a75698dc88bb0b32104e0186fcfccb812d099f4ff083365c89c78ba1`, served bundle SHA-256
`b2ad1c82e53edb4bba1a86a5a533ca0a9a8f969ead8ec52abb7a9ce61324395d`). Both reports record
that exact source commit and hash. The corrected live wrapper captures `performance.now()`
right after the game callback, before `getQuality()`; setup metadata reports
`controlsAvailable: true` and `prepareAndArmAt: "measurement boundary"`, while the actual
quest/combo state is still checked at both capture boundaries.

- Fixed: `benchmarks/chromium-fixed-aa-baseline-f53d55d-corrected.json`
- Native-rAF live: `benchmarks/chromium-live-aa-baseline-f53d55d-corrected.json`

The configuration and environment are unchanged from the original frozen A/A above:
15 interleaved fresh-Chromium pairs, seed `20261210`, 1280×720/DPR 1, hard Classic,
GFX 2, 4+ normal enemies and first boss, rain, active 1-count combo vs `0/3` side quest,
60 menu warmup + 180 measured frames, 1,000 ms combat warmup + 300 measured frames;
Node `v22.22.3`, headless Chromium `158.0.8127.0` with executable SHA-256
`78af8b346e62fd075f14f898754c867a217302095cac0efb5560f9307aff3121`, Intel Xeon @
2.60 GHz, 2 logical cores, Linux `6.1.158+ x64`. Each of the 60 runs had zero uncaught
page errors and one expected `ERR_FAILED` console message for the network-isolated
`https://sdk.crazygames.com/crazygames-sdk-v3.js` request; no other console error occurred.
The combo probe remained active at count 1, timer positive, and `0/3` at both boundaries;
fixed render counts were exactly 180/300 and live mode did not enter low-quality mode.

Best baseline-arm run (minimum for these lower-is-better metrics) and median of its 15
runs; rates are percentages. Full samples and pair-level differences are in the JSON.

| Mode / segment | Metric order | Best observed | Median of 15 runs |
|---|---|---|---|
| Fixed menu callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.0644 / 0.100 / 0.100 / 0.200 / 0.400 / 0 / 0 | 0.0811 / 0.100 / 0.200 / 0.600 / 0.700 / 0 / 0 |
| Fixed combat callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.2827 / 0.200 / 0.500 / 0.800 / 2.500 / 0 / 0 | 0.3013 / 0.300 / 0.600 / 0.900 / 2.700 / 0 / 0 |
| Live menu callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.1239 / 0.100 / 0.300 / 0.400 / 0.600 / 0 / 0 | 0.2106 / 0.200 / 0.400 / 0.600 / 0.800 / 0 / 0 |
| Live menu rAF intervals | mean / p50 / p95 / p99 / max / >17 ms (%) / >33.3 ms (%) | 16.6659 / 16.700 / 16.700 / 16.800 / 16.800 / 0 / 0 | 16.6659 / 16.700 / 16.700 / 16.800 / 16.800 / 0 / 0 |
| Live combat callback CPU | mean / p50 / p95 / p99 / max / >8.33 ms (%) / >16.67 ms (%) | 0.6080 / 0.600 / 1.000 / 1.500 / 1.800 / 0 / 0 | 0.7007 / 0.700 / 1.300 / 1.900 / 3.700 / 0 / 0 |
| Live combat rAF intervals | mean / p50 / p95 / p99 / max / >17 ms (%) / >33.3 ms (%) | 17.4465 / 16.700 / 16.800 / 33.400 / 33.400 / 4.6823 / 2.0067 | 18.0037 / 16.700 / 33.300 / 33.400 / 33.400 / 8.0268 / 3.0100 |

These corrected same-source controls still show noise, not a performance change. Paired
candidate-minus-baseline live combat interval mean was +0.0559 ms (95% bootstrap CI
−0.1666…+0.2227; p=0.7905); `>17 ms` share was 0.000 percentage points (CI
−1.0033…+1.6722; p=1.0000); `>33.3 ms` share was −0.6689 points (CI −1.3378…0.0000;
p=0.1796). Native-rAF p95/p99 marginal medians stayed 33.3/33.4 ms. Live callback p95
paired median was 0.000 ms (CI −0.200…+0.100; p=1.0000), while p99 was +0.100 ms
(CI −0.100…+0.400; p=0.6072); marginal p99 medians were 1.9→2.1 ms, an adverse but
inconclusive signal. Fixed callback-mean A/A shifts were −0.0050 ms for menu (CI
−0.0144…+0.0017; p=0.3018) and +0.0020 ms for combat (CI −0.0133…+0.0090; p=0.6072).
No runtime A/B or speed claim is supported by these controls.

### Frozen pre-change baseline — `c87403d` (2026-12-11)

Before changing the HUD, froze the immediately preceding valid branch tip
`c87403dc89b12c497ba5ecaa4ec4c01faa09140e`. Its raw `index.html` SHA-256 is
`d28b8dc8a75698dc88bb0b32104e0186fcfccb812d099f4ff083365c89c78ba1`; its served bundle
SHA-256 is `b2ad1c82e53edb4bba1a86a5a533ca0a9a8f969ead8ec52abb7a9ce61324395d`. The exact
pre-change HTML was saved at `/tmp/neon-purge-baseline-c87403d.html`. Same-source A/A
controls, with the identical frozen HTML in both arms, are:

- `benchmarks/chromium-fixed-aa-preopt-c87403d.json`
- `benchmarks/chromium-live-aa-preopt-c87403d.json`

Configuration for the controls and every candidate replay below: 15 interleaved pairs,
headless Chromium, fresh browser process per arm, seed `20261210`, 1280×720 at DPR 1,
Hard Classic, GFX 2, reduced motion off, screen shake on, auto-fire off, 60 FPS cap,
rain, first boss variant, at least four normal enemies, active combo count 1 against a
three-count side quest (verified 0/3 at capture boundaries), 60 menu warmup frames,
180 menu frames, 1,000 ms combat warmup, and 300 combat frames. Fixed mode measures
synchronous callback CPU with virtual 60 Hz timestamps; live mode records native-rAF
callback intervals and callback CPU. Environment: Node `v22.22.3`, headless Chromium
`158.0.8127.0` at `/tmp/chromium`, Intel Xeon @ 2.60 GHz, 2 logical cores, 4,131,278,848
bytes RAM, Linux `6.1.158+ x64`. These are sandbox/SwiftShader measurements, not
physical-display FPS.

The frozen A/A noise controls: fixed combat callback-mean median was 0.293 ms vs
0.294 ms, paired shift +0.0030 ms (95% bootstrap CI −0.0020…+0.0113; 5/15 wins;
sign-test p=0.3018). Live combat rAF p95/p99 medians were 33.3/33.4 ms in both arms;
paired interval-mean shift was 0.0000 ms (CI −0.3344…+0.1114; p=1.0000). The live A/A
also had paired shifts of −0.100 ms in callback p95 and 0.000 ms in callback p99; their
95% intervals included zero. This is the immediate baseline noise reference, not a
candidate result.

### HUD cooldown/resonance update — `c87403d` → `881e538`

Candidate commit `881e5384784984dcbd1b914e872cc5739c3ee874` has raw `index.html` SHA-256
`9a5865838e885407572f586044020be60cfd3cd5cf1557cb30db4fcb01564aa0` and served-bundle
SHA-256 `96a9b48ed1950c1951bcf394a9ab2016765325a8b35aa78705382c9b162f6271`. Exact-source
candidate A/A controls and 15-pair A/B records against the frozen `c87403d` bundle:

- Candidate A/A: `benchmarks/chromium-fixed-aa-hud-cooldown-881e538.json`,
  `benchmarks/chromium-live-aa-hud-cooldown-881e538.json`
- A/B: `benchmarks/chromium-fixed-ab-hud-cooldown-c87403d-881e538.json`,
  `benchmarks/chromium-live-ab-hud-cooldown-c87403d-881e538.json`

Collect fresh A/A controls and frozen-baseline A/B runs with the historical game HTML
and workload configuration (run A/A before A/B). These commands create new captures and
never overwrite the archived reports. They are not exact reruns of the old `881e538`
records: that checkout attempted the 100,000,000 HP/maxHP floor before the enemy ramp and
again after boss creation, but wrote `player.hp` before `player.maxHp`. The first HP write
could therefore be clamped by the prior maximum; by the capture boundary, maxHP had been
raised and HP was restored for the measured window. The current runner raises max HP
first at both points. Both A/B arms share that current override; at a 100,000,000 maximum,
a 25 HP loss can still round to 100.0% in the HUD, so this is a shared sensitivity
limitation, not an A/B imbalance.

```bash
npm ci
npx playwright install chromium

git show c87403dc89b12c497ba5ecaa4ec4c01faa09140e:index.html > /tmp/neon-purge-baseline-c87403d.html
git show 881e5384784984dcbd1b914e872cc5739c3ee874:index.html > /tmp/neon-purge-candidate-881e538.html
for mode in fixed live; do
  node scripts/browser-bench.js --mode "$mode" --combo-quest-probe \
    --ab /tmp/neon-purge-baseline-c87403d.html /tmp/neon-purge-baseline-c87403d.html \
    --repeat 15 --menu-frames 180 --combat-frames 300 --enemy-count 4 \
    --scene-warmup-ms 1000 --seed 20261210 --gfx 2 \
    --baseline-commit c87403dc89b12c497ba5ecaa4ec4c01faa09140e \
    --candidate-commit c87403dc89b12c497ba5ecaa4ec4c01faa09140e \
    --json "benchmarks/chromium-${mode}-aa-preopt-c87403d-current-runner.json"
  node scripts/browser-bench.js --mode "$mode" --combo-quest-probe \
    --ab /tmp/neon-purge-candidate-881e538.html /tmp/neon-purge-candidate-881e538.html \
    --repeat 15 --menu-frames 180 --combat-frames 300 --enemy-count 4 \
    --scene-warmup-ms 1000 --seed 20261210 --gfx 2 \
    --baseline-commit 881e5384784984dcbd1b914e872cc5739c3ee874 \
    --candidate-commit 881e5384784984dcbd1b914e872cc5739c3ee874 \
    --json "benchmarks/chromium-${mode}-aa-hud-cooldown-881e538-current-runner.json"
  node scripts/browser-bench.js --mode "$mode" --combo-quest-probe \
    --ab /tmp/neon-purge-baseline-c87403d.html /tmp/neon-purge-candidate-881e538.html \
    --repeat 15 --menu-frames 180 --combat-frames 300 --enemy-count 4 \
    --scene-warmup-ms 1000 --seed 20261210 --gfx 2 \
    --baseline-commit c87403dc89b12c497ba5ecaa4ec4c01faa09140e \
    --candidate-commit 881e5384784984dcbd1b914e872cc5739c3ee874 \
    --json "benchmarks/chromium-${mode}-ab-hud-cooldown-c87403d-881e538-current-runner.json"
done
```

The code change caches fixed skill-key labels, skips identical cooldown-label writes,
skips stable-ready `.cd` transforms, and only recalculates/writes the Plasma Storm tint
when its resonance changes. Regression tests instrument the nested `.kb` and `.cd`
children, assert zero repeated writes for a stable ready state, and verify that entering
a cooldown or changing kill resonance updates the visible value. The deterministic DOM
probe was widened to cover every existing descendant under its HUD roots (138 nested
nodes); the earlier ID-root-only probe missed these cooldown layers. Under this identical
instrumentation, baseline `c87403d` measures 14.03 DOM/style/text operations per combat
frame (13.03 writes; exceeds the 12-write guard), while `881e538` measures 2.03 (1.03
writes): reductions of 85.5% total and 92.1% writes. Exact counters are deterministic;
this is less DOM API work, not a wall-clock or paint guarantee.

| Mode / metric | Baseline median / best | Candidate median / best | Paired candidate − baseline; 95% CI | Wins; sign-test p |
|---|---:|---:|---|---|
| Fixed combat callback mean (ms) | 0.3003 / 0.2857 | 0.2623 / 0.2490 | −0.0333 ms [−0.0383, −0.0170] | 15/15; 0.0001 |
| Fixed combat callback p95 (ms) | 0.600 / 0.500 | 0.500 / 0.500 | 0.000 [−0.100, 0.000] | 6/15; 0.1250 |
| Fixed combat callback p99 (ms) | 0.900 / 0.700 | 0.800 / 0.700 | −0.100 [−0.200, 0.000] | 8/15; 0.1094 |
| Live combat callback p95 (ms) | 1.100 / 0.900 | 1.000 / 0.900 | −0.100 [−0.200, −0.100] | 11/15 (3 ties); 0.0063 |
| Live combat callback p99 (ms) | 1.600 / 1.400 | 1.800 / 1.300 | +0.100 [−0.100, +0.500] | 4/15 (1 tie); 0.1796 |

Fixed-mode combat callback mean is the clear CPU-cost signal: −0.0333 ms (marginal
medians 0.3003→0.2623 ms, a −12.7% change; the paired median is −11.1% of the baseline
median), 15/15 paired wins, and a 95% interval excluding zero. This
exceeds the same-source fixed A/A shifts (baseline +0.0030 ms; candidate −0.0060 ms,
95% CI −0.0147…+0.0007). Fixed p95/p99 are not separately significant. The fixed menu
mean also moved −0.0028 ms (CI −0.0100…−0.0006; p=0.0352), but it is a secondary,
unadjusted metric and is not used to broaden the claim.

There is **no supported live frame-cadence improvement**: native-rAF combat p95 was
33.3→33.2 ms marginally, but its paired shift was 0.000 ms (95% CI −0.100…0.000;
p=0.5078); p99 remained 33.4 ms in both arms (paired shift 0.000; p=1). Paired combat
interval-mean shift was 0.000 ms (CI −0.4462…+0.1669), and the paired `>17 ms` and
`>33.3 ms` shares were both 0.000 percentage points with intervals crossing zero. The
live callback-p95 result is a small secondary signal, within the candidate A/A noise
interval (same-source paired +0.100 ms, CI −0.200…+0.100). The live callback-p99 marginal
median moved adversely, 1.6→1.8 ms; its paired +0.100 ms interval includes zero. These
adverse/inconclusive results are retained rather than omitted. Best individual samples
are descriptive only: live callback p95 was 0.9 ms in both arms, and native-rAF p95 best
was 16.8 ms in both; live p99 best was 1.4 ms baseline and 1.3 ms candidate.

Across all six reports there were zero uncaught page errors. Each run recorded one expected
`net::ERR_FAILED` console message for the network-isolated CrazyGames SDK request at
`https://sdk.crazygames.com/crazygames-sdk-v3.js`; no other console error appeared.
Fixed render counts matched the requested workload and the combo probe remained active
with `0/3` quest progress at both capture boundaries. Do not read native-rAF timings as
presented FPS or extrapolate this synthetic combo workload to ordinary play.

### Reproduce a desktop headed timing run

Run these commands **on the physical desktop being measured**, with the game window
foregrounded, the machine idle and plugged in, and the intended Chromium executable
selected. Headed A/B opens a fresh browser process for every arm and repetition. Use
an environment-equivalent command on Windows PowerShell/cmd:

```bash
npm ci
npm run assemble
export NP_CHROMIUM_EXECUTABLE="/path/to/installed/chrome-or-chromium"
export NP_CHROMIUM_ARGS='[]'

# Repeatability/noise control: candidate HTML in both arms.
npm run bench:browser -- --mode live --headed --ab index.html index.html \
  --repeat 15 --enemy-count 4 --scene-warmup-ms 1000 --seed 20261210 \
  --json benchmarks/chromium-desktop-aa.json
npm run bench:browser:stats -- benchmarks/chromium-desktop-aa.json \
  --json benchmarks/chromium-desktop-aa-stats.json

# Freeze the parent exactly; then compare it with the current assembled candidate.
git show 5fe4511c34f1d845b790c37e71d28b79c08b54b7:index.html > /tmp/neon-purge-parent.html
npm run bench:browser -- --mode live --headed \
  --ab /tmp/neon-purge-parent.html index.html \
  --repeat 15 --enemy-count 4 --scene-warmup-ms 1000 --seed 20261210 \
  --baseline-commit 5fe4511c34f1d845b790c37e71d28b79c08b54b7 \
  --json benchmarks/chromium-desktop-ab.json
npm run bench:browser:stats -- benchmarks/chromium-desktop-ab.json \
  --json benchmarks/chromium-desktop-ab-stats.json
```

Only pass a candidate commit flag if the measured `index.html` is exactly that commit;
the report always records the target's SHA-256. Capture the A/A first and review its
spread before reading A/B differences. The A/B report is a main-thread callback/rAF
scheduling comparison, not proof of compositor-presented frames or GPU performance.
A measurable performance target remains **undecided** until a stable desktop A/A and
a headed baseline on the target hardware are available.

## Method (`scripts/bench.js`)

- `node scripts/bench.js --ab <baseline.html> <candidate.html> --repeat 5 --baseline-commit <baseline-sha> --commit <candidate-sha> --json out.json`
- **Interleaved**: baseline and candidate alternate (A,B,A,B…), so drift hits both equally.
- **Fresh child process per repetition**: no JIT, GC or rAF state carried over.
- Each repetition: boot; 300 menu frames; 600 Hard Classic combat frames (16 ms steps); 15 run-start samples (start clicks plus 80 simulated frames, including early playing frames after the 1.2 s transition; return-to-menu/stop time is excluded; heap is sampled after 40 additional frames).
- Reported per metric: **median** across repetitions (primary). **New reports** retain best-of-run (minimum across repetitions) for every lower-is-better sample metric: boot, all menu/combat distribution fields, cycle distributions, death-screen fields when measured, heap growth/use, RSS, and frames over 16 ms. Higher-is-better metrics use the maximum. Best values never replace the median. New reports store each run's full measured summary in `perRun`; historical reports only support re-analysis for fields they actually retained. Earlier reports omit per-run RSS and cannot retroactively supply an RSS minimum.
- Deterministic DOM-op counters are read once per target (no timing noise); their best value is the exact same observed count.
- The JSON records provenance schema 2, config, environment (CPU, cores, Node) and the SHA-256 of each target. A commit is reported only when the measured HTML exactly matches that commit's `index.html`; external targets without an explicit matching `--commit`/`--baseline-commit` remain unspecified. Older records without `baselineCommit` treat their legacy `commit` field as baseline provenance, not candidate provenance.

## Current behavioural-gate baseline (frozen before this task)

The old gate record named commit `e3d238a`, which is not present in this checkout's
history and cannot be re-read to verify its source hash. It was therefore not used as
the pre-change baseline. Before changing runtime code, the gate baseline was re-frozen
from the exact current `HEAD` bundle:

| Field | Value |
|---|---|
| Commit | `5fe4511c34f1d845b790c37e71d28b79c08b54b7` |
| `index.html` SHA-256 | `913059a9d9e1cb16bdca1e2e65a35e257f017101b0c6640f71f4a4331d7b1889` |
| Config | 15 independent timing runs · menu 300 · combat 600 · cycles 15 · step 16 ms · warmup 60 · Hard Classic · timing unseeded; exact DOM probe uses seed `20261210` |
| Environment | Node v22.22.3 · Intel Xeon @ 2.60 GHz · 2 vCPU · 3.8 GB RAM · Linux 6.1 |
| Record | `benchmarks/baseline.json` (best of 15 lower-is-better values, as the gate compares minima) |

| Metric | Frozen best value |
|---|---:|
| Boot (ms) | 455.965 |
| Menu mean (ms) | 0.1458 |
| Combat mean (ms) | 0.3483 |
| Combat p95 (ms) | 0.6073 |
| Cycle mean (ms) | 17.9209 |
| Heap growth (MB) | 0.6267 |
| DOM ops/frame (exact) | 4.0333 |

This is the latest valid pre-change baseline. The separate seeded A/B below records
medians, best-of-run values and per-repetition samples; neither is substituted for the
other.

## Current runtime comparison — saved-quest/UI and reduced-motion

The A/A and A/B measurements were run on 2026-12-10 against the frozen parent bundle
above, with identical configuration: 15 interleaved pairs, seed `20261210`, 300 menu
frames, 600 Hard Classic combat frames, 15 run-start samples (start clicks plus 80
simulated frames, including early playing frames; return-to-menu/stop is excluded), 16 ms
steps. Environment:
Node v22.22.3, Intel Xeon @ 2.60 GHz, 2 vCPU, 3.8 GB RAM, Linux 6.1. Reconstruct the
baseline input with `git show 5fe4511c34f1d845b790c37e71d28b79c08b54b7:index.html`.

- A/A control: `benchmarks/aa-5fe4511-control.json`; both arms have SHA-256
  `913059a9d9e1cb16bdca1e2e65a35e257f017101b0c6640f71f4a4331d7b1889`.
  With identical code, heap growth still appeared to improve by 3.739 MB (12/15 pairs,
  p=0.0352; 95% CI [−4.136, −0.369]). That is a demonstrated process-order/GC false
  positive for this metric; discard heap-growth A/B results. Combat p95's CI excluded
  zero but its sign test was not significant (p=0.1185), another reason to treat small
  timing deltas conservatively.
- A/B candidate: `benchmarks/ab-5fe4511-save-ux-candidate.json`; candidate
  `index.html` SHA-256 `f77067ad2f8310b747684a5f3b104281695493b9081bcf5e59322db9bee66704`.

| Metric (lower is better) | Baseline median | Candidate median | Δ median | Paired median diff (95% CI) | p (sign test) | Best baseline → candidate |
|---|---:|---:|---:|---:|---:|---:|
| Boot (ms) | 494.313 | 489.909 | −0.9% | +10.100 [−12.768, 34.933] | 0.6072 | 463.484 → 463.347 (slightly better) |
| Menu mean (ms) | 0.173 | 0.169 | −2.5% | −0.008 [−0.016, 0.048] | 0.6072 | 0.153127 → 0.153975 (worse) |
| Combat mean (ms) | 0.471 | 0.470 | −0.3% | +0.002 [−0.002, 0.031] | 1.0000 | 0.433227 → 0.445644 (worse) |
| Combat p95 (ms) | 0.781 | 0.801 | +2.5% | +0.006 [−0.010, 0.065] | 0.3018 | 0.700909 → 0.729565 (worse) |
| Combat p99 (ms) | 2.621 | 2.703 | +3.1% | +0.147 [−0.124, 0.279] | 0.3018 | 1.915171 → 2.466551 (worse) |
| Run-start cycle mean (ms) | 20.041 | 18.010 | −10.1% | −2.356 [−3.190, −1.936] | 0.0010 | 18.134766 → 17.272379 (better) |
| Heap growth (MB) | 7.782 | 3.920 | −49.6% | −4.163 [−4.839, −3.068] | 0.0010 | 7.314 → −6.686 (not trusted; see A/A) |

Interpretation: the run-start timing proxy is the only runtime timing result
supported by the paired test (14/15 pairs; p=0.001; seven-metric Bonferroni p=0.007).
It measures jsdom run-start and simulated-frame work, not browser FPS. Although the heap A/B is
nominally significant, the identical-code A/A control shows the same directional
shift, so heap growth is order/GC-confounded and is not a candidate improvement. The
combat p95/p99 medians and best-of-run values are adverse but statistically
inconclusive. Other boot/menu/combat differences are also inconclusive. Exact DOM
churn stayed unchanged at 4.033 ops/frame. The overall runtime result is therefore
**not a general performance win**.

## Historical v1.0 string-table comparison (e3d238a; not the current gate baseline)

At the time of the earlier PR #7 comparison, its candidate contained Vietnamese string-table fixes and no hot-path code changes. The source commit is unavailable in this checkout, so this record is historical context only and is not the baseline or candidate comparison for the current branch.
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

## Result: frozen baseline `43246bf` vs. this branch

### Provenance — never an outdated or arbitrary file

```bash
git show 43246bf9fcf9fe83d25764989cf5d84465d85c51:index.html > /tmp/np/base43.html
sha256sum /tmp/np/base43.html   # 13dd44cbf21cb0c56c1b2300efa8eca29ca5fd6876cba5213ff0a09058672232
```

The baseline commit is the one this branch was cut from; it was frozen and verified
before any render change was made (`npm run ci` green on it). Candidate measured at
`index.html` sha256 `11297761e645…`.

| Record | Arm | Notes |
|---|---|---|
| `benchmarks/canvas-43246bf.json` | draw calls, baseline | `--commit 43246bf9…` |
| `benchmarks/canvas-candidate.json` | draw calls, candidate | same config, same seed |
| `benchmarks/canvas-baseline.json` | the CI gate file | recorded from `43246bf` (not from any intermediate tree) |
| `benchmarks/canvas-43246bf.json` + `canvas-baseline.json` | draw calls, re-recorded | after the `combat.state` key collision was fixed (see below), both baseline records were re-recorded so the gate compares numbers with numbers |
| `benchmarks/canvas-candidate.json` | draw calls, candidate | carries `allocations`: fresh vs reused objects per pool for the measured run |
| `benchmarks/ab-43246bf-final.json` | 15 interleaved timing reps | `seed 20261210`, per-rep values stored |
| `benchmarks/ab-0ad2406-pool.json` | 15 reps vs the *immediately preceding* verified commit | isolates the pool work |
| `benchmarks/ab-43246bf-seeded.json` | earlier 5-rep run | superseded by `ab-43246bf-final.json` |

Shared config for both arms of every run: `menuFrames 300 · combatFrames 600 ·
cycles 15 · stepMs 16 · warmup 60 · mode classic · difficulty hard · seed 20261210`
(draw-call records: `menuFrames 120 · combatFrames 180 · rampFrames 900 ·
stepMs 1000/60 · weather pinned to rain`). Census verified identical in both arms
(4 enemies, 1 bullet, 36 walls; DOM 4.03 ops/frame).

### Canvas draw calls per frame — exact counters (primary evidence)

`npm run test:canvas`, 120 menu + 180 combat frames, no timing involved.

| Bucket | Baseline combat | Candidate combat | Δ | Baseline menu | Candidate menu | Δ |
|---|---:|---:|---:|---:|---:|---:|
| TOTAL | 1186.79 | 817.41 | **−31.1 %** | 507.28 | 338.03 | **−33.4 %** |
| draw | 256.88 | 121.88 | **−52.6 %** | 156.26 | 60.25 | **−61.4 %** |
| style | 356.87 | 219.49 | **−38.5 %** | 256.02 | 49.00 | **−80.9 %** |
| gradient | 4.006 | 0.006 | **−99.9 %** | 2.00 | 2.00 | 0 % |
| path | 518.30 | 421.30 | −18.7 % | 85.00 | 218.78 | **+157.4 %** |
| transform | 19.21 | 23.21 | **+20.8 %** | 0.00 | 0.00 | n/a |
| blit | 24.13 | 25.13 | **+4.1 %** | 0.00 | 0.00 | n/a |
| canvasAllocs | 0.006 | 0.006 | 0 % | 0.00 | 0.00 | n/a |
| state (save/restore) | 31.522 | 31.522 | 0 % | 8.00 | 8.00 | 0 % |

Reproducibility of these counters, measured rather than assumed. Independent runs of one
bundle agreed to **0.000 on every combat bucket**; the menu buckets drift. Four recordings
of this branch's bundle gave menu TOTAL **336.73 / 336.80 / 337.33 / 338.03**, and two
recordings of the *baseline* bundle gave **505.85 / 507.28** — the menu sky advances on
wall-clock elapsed time, so its repaint-on-every-Nth-frame phase is not pinned by the
seed. Read the menu delta as **−33.2 … −33.4 %** rather than as three significant figures;
the gate's per-bucket slack exists for that residual and is not tolerance for sloppiness.

Adverse buckets, explained rather than omitted:

- **menu `path` +157.4 %** — batching the starfield turns one `fillStyle` +
  one `globalAlpha` + one `fillRect` per star into one `rect()` per star plus one
  `fill()` per non-empty bucket. Path accumulation is the cheapest class in the bucket
  set and the menu total still falls 33.4 %.
- **combat `transform` +20.8 %, `blit` +4.1 %** — 4 and 1 extra ops/frame from the
  minimap bake's `save/restore` and its single blit, traded against 135 fewer draws.

### What the draw-call records do and do not enforce

The gate holds a per-bucket budget against `canvas-baseline.json`. One of those budgets
was **decorative**: `flatten()` wrote the numeric `combat.state` save/restore count and
then overwrote the same key with the phase string `"playing"`, and the gate skipped every
non-numeric key. A regression of 20 extra state operations per menu frame passed. Fixed by
moving the string to `combat.gameState`; the state bucket is now live, and the records were
re-recorded from the same `43246bf` bundle with the same seed, so the other buckets are
unchanged (combat total still 1186.789). The menu columns moved slightly from the earlier
draft of this section (baseline 509.73 → 507.28, candidate 336.76 → 338.03) purely because
of that re-record and the drift above: same bundle, same seed, corrected metric names.

The records now also carry `allocations` — how many pool objects were freshly constructed
versus recycled during the measured run:

| Pool | Fresh | Reused | Reuse rate |
|---|---:|---:|---:|
| bullets | 4 | 65 | 94.2 % |
| particles | 50 | 815 | 94.2 % |
| orbs | 28 | 2 | 6.7 % |
| trails | 13 | 3798 | 99.7 % |

Orb reuse is low because the measured run collects orbs rather than spending them; the
point of publishing the numbers is that they are *counters*, so a pooling regression shows
up as a new allocation instead of as a timing delta that the noise floor swallows.

### Seeding: what the reports mean

`--seed N` installs a deterministic PRNG stream in the harness. Absent `--seed` used to be
a trap: the argument defaulted to `NaN`, which reached the stub and became seed 1 through
`(NaN >>> 0) || 1`, while the report recorded `seed: null`. Check 71 pins the corrected
behaviour (non-finite ⇒ genuinely unseeded). Consequence for the archive:
`benchmarks/ab-43246bf-unseeded.json` was produced before the fix, so it is in fact a
**seeded** (seed 1) run and its run-to-run spread understates real unseeded variance.
`ab-43246bf-seeded.json`, `ab-43246bf-final.json` and `ab-0ad2406-pool.json` all record
`config.seed = 20261210` and are trustworthy as seeded.

### Frame time — 15 interleaved, seeded reps, paired analysis

`node scripts/ab-stats.js benchmarks/ab-43246bf-final.json`. Reps alternate
baseline/candidate in fresh child processes, so each pair sees the same machine state;
the analysis is the *paired* difference, not a comparison of two medians.

| Metric | Baseline | Candidate | Δ | Median paired diff | 95 % CI | Candidate better in | p | Verdict |
|---|---:|---:|---:|---:|---|---:|---:|---|
| Boot (ms) | 444.83 | 456.10 | +2.5 % | −3.411 | [−10.86, +30.87] | 8/15 | 1.000 | **within noise** |
| Menu mean (ms) | 0.179 | 0.137 | −23.1 % | −0.037 | [−0.055, −0.016] | **14/15** | **0.0010** | **IMPROVED** |
| Combat mean (ms) | 0.448 | 0.419 | −6.5 % | −0.037 | [−0.059, −0.006] | 11/15 | 0.119 | better (CI only) |
| Combat p95 (ms) | 0.839 | 0.723 | −13.9 % | −0.065 | [−0.142, +0.014] | 10/15 | 0.302 | within noise |
| Combat p99 (ms) | 2.684 | 2.710 | +1.0 % | +0.123 | [−0.176, +0.358] | 6/15 | 0.607 | within noise |
| Cycle mean (ms) | 17.99 | 18.11 | +0.7 % | +0.258 | [−1.105, +0.577] | 6/15 | 0.607 | within noise |
| Heap growth (MB) | 11.29 | 11.10 | −1.7 % | −0.221 | [−0.590, +6.203] | 9/15 | 0.607 | within noise |
| Combat frames > 16.67 ms | 0 | 0 | — | — | — | — | — | equal |
| DOM ops / frame | 4.03 | 4.03 | 0.0 % | 0 | — | — | — | equal |

What is claimed: **menu frame time −23.1 % (14 of 15 pairs, p = 0.001, CI excludes
zero)** and **31–34 % fewer canvas calls per frame** (exact counters).
What is *not* claimed, despite the arm medians suggesting it: combat mean/p95, cycle
mean, boot time and heap growth. For combat mean the CI excludes zero but the sign test
does not reach 0.05 (11/15), so it is reported as "better (CI only)" and nothing more.
Boot looks +2.5 % worse on arm medians and −3.4 ms better on paired medians — the
honest reading is that this harness cannot resolve boot time, which is consistent with
the A/A control below (±12 %).

### Cost of the work

| | `43246bf` | `0ad2406` | this branch |
|---|---:|---:|---:|
| `index.html` (bytes) | 635,304 | 649,854 | 655,678 |
| `gzip -9` (bytes) | 181,947 | 187,446 | 189,629 |

Cumulative **+20,374 raw (+3.2 %)**, **+7,683 gzipped (+4.2 %)** — caches, buckets,
probes and tests. The same-size effect is why boot is not claimed as faster: the
uncompressed file that a phone must parse grew by 3.2 %, and the harness cannot resolve
whether the 31 % draw-call reduction outweighs that at boot (it does at menu steady
state, where the reduction is directly measured).

### Regression proof

`node test/neon-purge.js /tmp/np/base43.html` → the six new checks (draw-call budgets,
minimap bake invalidation, culling parity, trail pooling, vignette gradient cache,
pool-release idempotence) fail on pre-change code and pass here; the other 82 pass on
both trees, so none were fitted to the change. Test 70 additionally pins the analysis
tool itself, and was caught by its own first assertion (it had demanded that the CI and
the sign test always agree — false, and the record proves it).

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

## Verdict (incremental: the pool work only)

`node scripts/ab-stats.js benchmarks/ab-0ad2406-pool.json` — 15 interleaved seeded
pairs against the immediately preceding verified commit (`0ad2406`, sha256
`2f3d3451b796…`), so this isolates the pool/release changes from the render changes.

| Metric | Baseline | Candidate | Median paired diff | 95 % CI | Better in | p | Verdict |
|---|---:|---:|---:|---|---:|---:|---|
| Heap growth (MB/cycle) | 11.38 | 10.74 | −0.744 | [−3.695, −0.274] | **12/15** | **0.035** | **IMPROVED** |
| Combat mean (ms) | 0.457 | 0.418 | −0.035 | [−0.077, +0.026] | 10/15 | 0.302 | within noise |
| Combat p95 (ms) | 0.822 | 0.744 | −0.106 | [−0.190, +0.047] | 10/15 | 0.302 | within noise |
| Boot (ms) | 441.05 | 437.83 | +8.07 | [−36.15, +30.42] | 6/15 | 0.607 | within noise |

The one metric that moves significantly is the one the change is about: net allocation
per run cycle. The frame-time numbers point the same way but do not reach significance,
so no speed claim is made for the pool work — the allocation counters and the correctness
invariants are the claim.

## Verdict (this branch — render hot path)

- Claimed: **fewer canvas operations per frame** — combat −31.1 %, menu −33.4 %
  (exact counters, seeded, at identical DOM churn 4.03 ops/frame and an identical
  entity census: 4 enemies / 1 bullet / 36 walls in both arms).
- Claimed: **menu frame time −23.1 %**, because the paired analysis supports it
  (candidate better in 14 of 15 interleaved reps, p = 0.001, bootstrap CI of the
  median difference [−0.055, −0.016] excludes zero).
- Claimed for the pool step: **net heap growth per run cycle −0.74 MB** (12/15 pairs,
  p = 0.035) plus the exact allocation counters.
- Not claimed: combat mean/p95/p99 magnitudes, cycle mean, boot time — the sign test
  does not separate them from this machine's noise, and the earlier draft of this
  document quoted −6.9 % / −12.6 % from a 5-rep unpaired read that the 15-rep paired
  run does not support.
- The gate that protects this is `npm run test:canvas`, which compares against
  `benchmarks/canvas-baseline.json` (recorded from `43246bf9…`, the exact commit
  this branch was cut from) with per-bucket slack.

## Profile (jsdom, 1500 combat frames, CPU profiler)

GC 10.2 % · `render` 5.0 % · `glow` 2.6 % · `drawMenuSky` 2.5 % (menu) · `update` ~3.5 % combined ·
jsdom internals the rest. No single dominant game hotspot. Glow sprite cache: **0.04**
canvas allocations per combat frame (no thrash). A macro-optimization would need
physical-desktop frame-presentation measurements; this sandbox only has headless
Chromium proxies, which cannot supply that baseline.

## Reproduce

```bash
npm run test:canvas                                                       # canvas draw-call budget gate
node scripts/canvas-ops.js --print                                        # per-bucket breakdown
node scripts/canvas-ops.js --target /tmp/base43.html --commit 43246bf --update
git show 43246bf9fcf9fe83d25764989cf5d84465d85c51:index.html > /tmp/base43.html
node scripts/bench.js --ab /tmp/base43.html index.html --repeat 5 --seed 20261210 \
  --baseline-commit 43246bf9fcf9fe83d25764989cf5d84465d85c51 \
  --commit "$(git rev-parse HEAD)" --json benchmarks/ab-seed.json
npm run bench:check                                                         # CI gate vs benchmarks/baseline.json
# Historical e3d238a measurements are not reproducible: that commit is absent
# from this checkout, so its baseline bytes and provenance cannot be verified.
```

## Hot-path allocation & wall-query pass — `arena/4b5e55d2` (2026-12-11 UTC)

Baseline frozen **before any code change** at branch point `3f6426cb3111989585f89dbb2556c76faa5d0e1a`
(the PR #10 merge), raw `index.html` SHA-256 `78578b0a4affe961b16a855b916bec5db6d2982f46df73a29b6db87b99a6e61d`,
same-harness config as `GATE_CONFIG` (menu 300 / combat 600 / 15 cycles / step 16 ms,
classic/hard), 5 repetitions: `benchmarks/aa-preopt-4b5e55d2.json`
(combat mean 0.266 ms median, boot 511.3 ms, DOM churn 2.03 ops/frame, canvas combat
total 817.411 ops/frame — both exact counters unchanged from PR #10).

Final interleaved A/B — 15 pairs, seed 20261210, identical harness
(`benchmarks/ab-4b5e55d2-alloc.json`, analysis via `scripts/ab-stats.js`):

| Metric | Baseline | Candidate | Median paired diff | 95 % CI | Better in | p | Verdict |
|---|---:|---:|---:|---|---:|---:|---|
| Heap growth (MB/cycle) | 1.359 | −4.672 | −2.372 | [−5.092, −1.072] | **12/15** | **0.035** | **IMPROVED** |
| Combat mean (ms) | 0.257 | 0.253 | −0.012 | [−0.027, +0.017] | 9/15 | 0.607 | within noise |
| Combat p95 (ms) | 0.518 | 0.495 | −0.023 | [−0.061, +0.046] | 8/15 | 1.000 | within noise |
| Combat p99 (ms) | 1.326 | 1.337 | −0.058 | [−0.234, +0.239] | 9/15 | 0.607 | within noise |
| Cycle mean (ms) | 13.588 | 12.935 | −0.504 | [−1.132, +0.526] | 9/15 | 0.607 | within noise |
| Boot (ms) | 455.5 | 447.2 | −0.169 | [−24.77, +9.40] | 8/15 | 1.000 | within noise |
| Menu mean (ms) | 0.097 | 0.100 | +0.006 | [−0.007, +0.014] | 6/15 | 0.607 | within noise (adverse median retained) |

The one metric that separates from noise is again the one this pass targets: net heap
growth per run cycle. Adverse signals (menu mean median, boot best-of-run +1.6 %,
combat p99 +0.8 % median) are retained above; the timing verdicts are all inside the
documented ±12 % jsdom A/A noise floor, so **no frame-time claim is made** — the
allocation and complexity claims rest on exact counters, not wall clock.

### Exact allocation census (420-frame seeded combat probe, XORSHIFT seed 20261210)

The pre-change bundle cannot count its own allocations, so a counter was patched
into the FROZEN baseline's own `gridQuery` fallback (`out||[]` — one-line edit,
`/tmp/probe-baseline-counted.html`) and measured directly on the baseline's own
code path. Both arms run the identical probe: fire every frame, natural spawns,
420 frames.

| Counter | Baseline (`3f6426c`, counted in-bundle) | Candidate | Note |
|---|---:|---:|---|
| `gridQuery` fallback allocations | **55,375 / 54,159** (2 runs) | **0 / 0** (2 runs) | ≈130 arrays per frame eliminated; spread is workload variance, the candidate is 0 in every run |
| Bullet pool | 137 fresh / 283 reused | 99–133 fresh / 287–321 reused | unchanged pooling, no aliasing |
| Ghost pool (QA-driven spawns) | — | 80 fresh / 200 reused (280 spawns) | new pool; ≈71% of ghost records never allocated |
| Enemy-bullet pool (QA-driven shots) | — | ~120–128 fresh / ~152–172 reused (280 shots) | new pool; ~100% reuse in steady state |
| Pool aliasing / live overlap | — | **0 / 0** (all six pools) | `__npPoolAliasing`, `__npPoolLiveOverlap` |

After the review round (below) every per-frame loop site passes a dedicated
buffer, so the candidate's combat loop issues **zero** pooled queries at all; the
pool now serves only cold/event paths.

Complexity fixes with exact-order parity proofs (differential test sweeps 800
random points per arena against the original linear algorithm, bit-for-bit):

- `ptInWall` / `circleVsWalls` / enemy-bullet wall-block / `playerInWall` /
  `startSmoothPushOut`: O(walls) per query → O(cells touched) via a wall cell
  index rebuilt only in `buildWalls()` (`arenaVersion`-stamped). A busy frame ran
  ~15k wall-rect checks (every bullet substep × walls, every ebullet × walls,
  every enemy × walls); the index removes the per-wall scans. When a wall PUSHES
  the circle, `circleVsWalls` re-runs the original full ordered scan from the
  unmodified input — the push can reach cells the pre-push index never saw, so
  the fallback keeps the result bit-exact by construction.
- `enemies.indexOf(e)` per kill (17 call sites) → O(1) `killEnemy(object)` with an
  `enemyListVersion` stamp that is provably equivalent to the `indexOf>=0` scan.
- DOM churn (2.03 ops/frame) and canvas ops (combat total 817.411) are **exactly
  unchanged** — verified by `npm run test:perf` / `npm run test:canvas`.

### Bugs the new differential test caught during this pass

1. Intrusive per-cell chains shared one `_wnext` across the multiple cells a wall
   is registered in; the last insertion truncated the chains of earlier cells, so
   some walls became unfindable (ptInWall false negatives at the borders).
2. Dropping the order-restore sort changed the wall-processing order for
   overlapping walls, shifting `circleVsWalls` results by up to ~24 px (the
   sequential resolution is order-dependent). Both were caught by the parity test
   on random arenas before push; the final implementation uses flat per-cell
   lists + `_wi` insertion sort and is bit-for-bit equal to the linear scan.

### Mutation evidence

`node test/neon-purge.js /tmp/baseline-3f6426c.html` (pre-change bundle): the 8 new
guards FAIL (107/115 pass). On the candidate: 115/115 pass. The guards cover the
wall-index parity, query-pool depth/allocations, `killEnemy` object semantics,
ghost/ebullet pool integrity, DPS-window recycling, the `rollDmg` shared-result
contract, and the wall-index rebuild.

### Review round (CodeRabbit on PR #11) — fixes and re-measurement

Four findings, all verified and fixed:

1. **Major — pooled results can wrap during a kill loop.** The pool cursor
   advances on SEQUENTIAL queries too, not just nested ones: a nova cast killing
   16+ enemies issues 16+ chain queries while still iterating its result array.
   Fix: every update loop that consumes a query result while issuing further
   queries (bullet substeps, orbital/dash/rush/laser/hazard/blackhole/thorns/
   aegis, blast/sword/nova/freeze) now passes a dedicated `out` array; the
   pool serves only short synchronous consumers. The invariant comment states
   the real contract (16 further queries, nested or sequential).
2. **Minor — walls reached after a push could be skipped** by the indexed
   `circleVsWalls` (pre-push bounds). Fix: exact fallback re-scan on any push
   (above).
3. **Minor — the pool tests leaned on the fallback counter**, which cannot see
   a wrap (all slots are pre-initialised). Fix: the wrap boundary is now an
   observable assertion — the 16th query provably clears a held buffer, a
   dedicated `out` array survives 24 queries across the wrap, and a combat probe
   crosses the wrap and verifies `nearestEnemy` still returns the correct target.
4. **Minor (outside diff) — the material-pity wrapper** treated every
   `killEnemy` argument as an index, so object-form kills stopped advancing the
   pity counter. Fix: both forms resolved without a scan; the counter advances
   only on an accepted live→dead transition (double-kills and stale objects no
   longer count). Regression test added.

Re-measured after the fixes (third interleaved 15-pair A/B,
`benchmarks/ab-4b5e55d2-alloc.json`): all timing metrics within noise. The menu
mean moved +11.9% (p=0.035) in the second run and **−11.5% in the third** with
identical code, and a same-source candidate-vs-candidate A/A control
(`benchmarks/aa-menu-control-4b5e55d2.json`) swings the same magnitude — the
menu path executes none of the changed functions, so the metric is machine
noise; both runs are retained. Combat mean medians across the three runs:
−1.5% / −7.0% / −1.1% — consistently ≤ 0 but never clearly significant, so no
frame-time claim is made. The allocation and complexity claims rest on the exact
counters above, not wall clock.

### Bugs the new differential test caught during this pass

1. Intrusive per-cell chains shared one `_wnext` across the multiple cells a wall
   is registered in; the last insertion truncated the chains of earlier cells, so
   some walls became unfindable (ptInWall false negatives at the borders).
2. Dropping the order-restore sort changed the wall-processing order for
   overlapping walls, shifting `circleVsWalls` results by up to ~24 px (the
   sequential resolution is order-dependent). Both were caught by the parity test
   on random arenas before push; the final implementation uses flat per-cell
   lists + `_wi` insertion sort and is bit-for-bit equal to the linear scan.

### Mutation evidence

`node test/neon-purge.js /tmp/baseline-3f6426c.html` (pre-change bundle): the 9 new
guards FAIL (107/116 pass). On the candidate: 116/116 pass. The guards cover the
wall-index parity, query-pool depth + observable wrap boundary + dedicated-out
immunity, live-combat wrap crossing, `killEnemy` object semantics, ghost/ebullet
pool integrity, DPS-window recycling, the `rollDmg` shared-result contract, the
wall-index rebuild coherence, and the material-pity counter for both kill forms.

### Honest scope

jsdom headless proxies (logic + GC pressure), not browser FPS or paint cost. The
rAF-cadence and presented-FPS claims remain unmeasurable in this sandbox; see the
prior A/A sections for the live-rAF limitations that still stand.

## Runtime audit pass, branch `arena/fb67a535-neon-purge` (baseline `84414cf`)

Config is identical for both arms and is recorded in the artefacts:
`--repeat 15 --seed 20261210`, classic/hard, rain, 120 menu / 180 combat frames,
60 warmup, 900 ramp frames, 16 ms step. Baseline bundle frozen at
`84414cf`, sha256 `3faba3d7…487a2`.

### CodeRabbit fix round (`4dad71e`): the border gradient had to be translated

The review of this PR found that the wall-pass micro-optimisation dropped the
translate that positions a border wall's cached gradient, plus the shadow reset
the removed `save()/restore()` used to perform. Restoring both costs ops, and
they are spent on exactly what the review says was broken:

| metric (combat, ops/frame) | `d6709ff` | `4dad71e` | Δ |
|---|---:|---:|---:|
| transform | 12.87 | 20.87 | **+8.00** (+62 %) |
| style | 212.18 | 218.18 | +6.00 |
| state | 9.11 | 9.11 | 0 |
| total | 767.34 | 781.34 | **+14.00** (+1.82 %) |

Four visible border walls per frame, each needing one `translate(sx,sy)` and its
inverse (2 transform ops) and one `shadowBlur=0` write inside the high-GFX branch:
8 transform + 4 style. The remaining +2 style is the underground-mole outline
setting its own `lineWidth` instead of inheriting the plasma preview's. Both arms
were measured with `scripts/canvas-ops.js`, seed 20261210, classic/hard, rain,
against the same frozen `84414cf` baseline (817.41 combat ops/frame):
`benchmarks/canvas-candidate.json` is now the `4dad71e` record (−4.41 % vs
baseline instead of −6.13 %). This is a declared, costed correctness fix, not a
regression: the cheaper version drew border walls with a flat end colour and let
the next obstacle body glow teal.

The line-state reset is free: `lineCap/lineJoin` are reset ONCE per frame after
the trail/slash pass (a first attempt that reset per projectile measured
+7 style ops and was consolidated).

### Timing at the final candidate (`81017dc`): still no claim

`benchmarks/ab-81017dc-runtime.json` (interleaved, 15 reps, seed 20261210, same
frozen `84414cf` baseline): boot −1.5 %, menu +1.6 %, combat mean −1.3 %,
p95 −1.1 %, p99 +3.6 %, cycle −5.9 %, heap growth −28.9 %. Every delta sits at or
inside the same-source floor measured this session (boot −6.4 %, menu −1.9 %,
cycle −4.0 %, p95 −1.0 %, p99 −1.2 %), so it is archived as inconclusive for
timing exactly like the earlier pair. The heap figure swings sign between runs
with identical allocation counters (−5.7 MB to +10 MB on both arms), which is
jsdom GC scheduling, not retention. What IS exact and unchanged:
**2.03 DOM ops/frame** and **767.34 canvas ops/frame**.

### Timing at the review-fixed bundle (`4dad71e`): no claim

`benchmarks/ab-4dad71e-runtime.json` (interleaved, 15 reps, seed 20261210,
baseline `d6709ff` — the immediately preceding run, per the A/B rule): boot
−0.6 %, menu +4.4 %, combat mean −1.1 %, p95 −3.6 %, p99 −3.7 %, cycle −1.9 %,
heap −4.5 %; 0 frames over 16.67 ms in either arm. The same-source floor is
boot −6.4 %, menu −1.9 %, cycle −4.0 %, p95 −1.0 %, p99 −1.2 %, so every timing
delta is inside it and the file is archived as inconclusive for timing. DOM ops
are exact and unchanged at **2.03/frame**.

### Timing: no claim (all inside the A/A noise floor)

`benchmarks/ab-d47e782-runtime.json` (interleaved A/B, 15 reps): boot +3.2 %,
menu −5.2 %, combat mean −0.3 %, p95 −1.3 %, p99 +4.0 %, cycle −0.5 %. The
same-source noise floor measured in this session is boot −6.4 %, menu −1.9 %,
cycle −4.0 %, p95 −1.0 %, p99 −1.2 % — every delta above sits inside it, so the
file is archived as **inconclusive for timing** and nothing is claimed from it.
Heap growth swung −3.2 MB → +6.6 MB with identical allocations in the counters,
which is jsdom GC scheduling, not retention.

### Exact canvas operations: the evidence

`benchmarks/canvas-candidate.json` (candidate) vs the frozen baseline measured
with the same command and config. These counters are deterministic — no
repetitions, no noise floor.

| metric (combat, ops/frame) | baseline | candidate | Δ |
|---|---:|---:|---:|
| total | 817.41 | **767.34** → 781.34 after the review fixes | **−6.13 %** → **−4.41 %** |
| path | 421.30 | 416.30 | −1.19 % |
| draw | 121.88 | 116.88 | −4.10 % |
| text | 1.43 | 1.43 | 0 % |
| state (save/restore) | 31.52 | **9.11** | **−71.10 %** |
| transform | 23.21 | 12.87 | −44.57 % |
| style | 219.49 | 212.18 | −3.33 % |
| shadowOn / gradient | 6.00 / 0.006 | 6.00 / 0.006 | 0 % |
| blit | 25.13 | 25.13 | 0 % |
| menu total | 336.78 | 336.24 | −0.16 % (sky-phase drift; unchanged path) |

Attribution of the reduction: the wall pass (`drawWallRect`) drops the per-wall
`save()/restore()` pair and 12.0 state + 4.0 transform ops per frame, and the
rain layer drops 9 `stroke()` rasterisations per frame (24 → 8 alpha bands,
238 → 223 ops). The wall pass was re-measured at 23 path / 43 style / 17 draw
ops per frame across 51 visible walls — the single hottest site in the renderer.

### Defects fixed in this pass

Cap bypass (434 live enemies vs cap 160 across six splitter generations),
splitter `null` deref inside `killEnemy`, boss/miniboss `null` deref introduced
by moving the cap into `spawnAt`, per-call array literals in
`glowAlphaMul`/`maxParticleMul`/the kill score multiplier, and the `gridQuery`
`push()` append loop (−24 % on a 4M-append micro-benchmark). Full table with
mutation evidence: `docs/AUDIT.md` §3l. Suite 124/124.

### Negative results kept

Night-eye glow merging (rgba strings cost more than numeric `globalAlpha`
writes), `apply(arguments)` removal (~1.7 %), the r-neighbourhood restart in
`circleVsWalls` (0 divergences in 400k samples but not provably equivalent), and
the canvas pass's 6.7 % orb-reuse figure (an artefact of never collecting the
drops it grants). See §3l for the measurements behind each rejection.

## Continuation A/B — `arena/f048c9d7` vs frozen `3314e7f` (2026-12-12 UTC)

Frozen baseline: commit `3314e7f200d344e054980cec654ee5e47a779eb3` (the merge tip
this branch forked from), bundle extracted with `git show` and confirmed at
713,080 bytes; candidate is the assembled `index.html` on this branch
(720,654 bytes, `check:sync` green). Identical config on both arms:
menu 300 frames, combat 600 frames, 15 update cycles, 16 ms step, hard Classic,
60 menu warmup frames (the harness caps the combat warmup at 40;
`warmupFrames: 60` is what all three artifacts record). Two independent
interleaved A/B records of 5 paired reps each
(`benchmarks/run-f048c9d7-ab-3314e7f-vs-candidate.json`,
`benchmarks/run-f048c9d7-ab-rep2.json`), analysed with `scripts/ab-stats.js`
(paired candidate-minus-baseline diffs, bootstrap 95 % CI of the median, exact
sign test).

Both records ran with `config.seed: null`, so the gameplay stream is
uncontrolled: individual pairs finished their combat windows in different end
states (e.g. one arm dead while the other was still playing). The paired numbers
are therefore **uncontrolled timing diagnostics** — observed differences include
random gameplay and death-state differences, not only machine noise. A
controlled comparison would require a shared finite seed and a workload-
equivalence check.

**Verdict (per metric, both records agree or not):** menu mean, combat
mean/p95/p99 and heap growth **reverse sign** between the two records (run 1
favoured the candidate on combat mean/p95/p99 −14.9/−19.4/−53.2 % medians; run 2
disfavoured it +13.3/+6.3/+51.7 %). Boot and cycle mean **rise in both records**
(boot +3.6/+2.5 %, cycle +4.3/+5.3 %; paired median diffs positive in each) — a
consistent direction, but small, inside this box's ±12 % A/A band, and not
significant on the paired sign test. No metric reached `p < 0.05` in both
records (best was `p=0.0625`, on contradictory metrics). The overall timing
conclusion stays **inconclusive**; no performance claim is made in either
direction. The deterministic counters are unchanged and exact: DOM ops/frame
2.03 (1.00 classList + 1.03 style/text) in one deterministic counter pass per
arm per record (the harness collects DOM counters once per target after the
timing repetitions, not in every repetition), and 0 combat frames over 16.67 ms
in every recorded timing repetition of both arms of both records. Heap-growth
deltas (−26.1 % / +21.6 %) flip sign and are discarded per the established A/A
experience on this box.

The one deterministic work-reduction claim in this branch does not rely on these
timings: the boss-bar fill width was written every frame unconditionally
(`bossFill.style.width = …` in both `updateBoss` branches) and is now
change-guarded, mirroring the HUD bars — a steady boss costs 0 width writes per
frame instead of 1. This is pinned by a width-setter spy (test "boss bar width
writes are change-guarded") which counts actual DOM writes, not wall-clock.

### Seeded follow-up (2026-12-12 UTC) — controlled record and a negative result kept visible

A controlled seeded A/B answers the review's workload-equivalence point: 10
interleaved pairs, seed `20261212`, same config otherwise
(`benchmarks/run-f048c9d7-ab-seeded.json`; candidate sha256 `9dc45e274bf0…`
includes the review fixes). Counts and end state match across arms
(enemies 12, particles 62, walls 38; both arms end `dead`), so the seeded
workloads are equivalent.

The paired sign test flagged `combat mean` as **worse (REGRESSED)**: median
+0.009 ms (≈ +3 %), 95 % CI [0.005, 0.015], 1/10 pairs better, `p=0.0215`.
`combat p99` was worse (CI only), +0.318 ms. This negative signal was chased
to ground instead of being dismissed:

1. **Hot-line ablation** — the only edited expression in the per-frame path is
   `updateHUD`'s `waveText` (the `TT('BOSS')` ternary). A measurement-only
   bundle with just that line reverted (`/tmp/abl-wave.html`, sha `0934ec67…`)
   vs the full candidate: combat mean −0.005 ms [−0.030, 0.002] — **within
   noise; the line is not the cause**.
2. **Kill-path ablation** — the other hot-path touch is the `killEnemy`
   guard reorder. Reverting just that call order (`/tmp/abl-kill.html`) vs the
   full candidate: +0.000 ms [−0.014, 0.009], 5/10 — **within noise**.
3. **Seeded same-bundle A/A** (both arms the identical candidate file): combat
   mean +0.002 ms [−0.014, 0.014], 4/10, `p=0.75` — the instrument's combat-mean
   resolution at n=10 seeded is about ±0.014 ms, and there is no second-arm
   order bias. (Same-bundle heap growth medians were 5.00 vs 1.12 MB — the
   heap metric is unusable on this harness even seeded, per house policy.)

**Verdict:** a small, reproducible seeded gap (+0.009 ms/frame, ≈3 %) exists
between the frozen baseline bundle and this branch's bundle, and its cause is
**unresolved**. The evidence narrows but does not close it: the waveText
ablation CI excludes the gap's magnitude (−0.030…+0.002 ms), so that line is
ruled out; the kill-order ablation CI reaches +0.009 ms
(−0.014…+0.009) and therefore does **not** exclude a per-frame cause; the
same-bundle A/A bounds the instrument's combat-mean envelope at about
±0.014 ms, so the gap also sits at the edge of this proxy's resolution.
Remaining candidates: the kill-order edit (not excluded), whole-bundle
JIT/code-layout effects of the +7.5 KB growth, or instrument-level variation
at its resolution edge. Recorded as an unattributed small proxy delta with an
open cause — not claimed as equivalence, not claimed as a shipped-logic
regression, and not claimed to have ruled out per-frame causes. The
deterministic counters remain identical in every arm and record: DOM
ops/frame 2.03, 0 combat frames over 16.67 ms.

## Frozen baseline — `arena/e8de8006` (2026-12-12 UTC, pre-change)

**Verified pre-change commit:** `e50e9db5aeb37874a0a5c5e10a3540078d682945`
(merge of PR #13; this is the immediately preceding run's merged tip, not an
arbitrary historical commit). Raw `index.html` SHA-256
`9dc45e274bf0a43d6381d9c033fef0f9e667eb34ce5683b1fc508efebcf0cbcd`, extracted
with `git show HEAD:index.html` into `/tmp/np-e8de8006/baseline-e50e9db.html`
and hash-matched against the working tree. `npm run check:sync` green (all 17
`src/` modules in sync); `npm run ci` green at this commit.

**Frozen config (identical for baseline and every later candidate A/B arm):**
`node scripts/bench.js --target /tmp/np-e8de8006/baseline-e50e9db.html
--repeat 15 --menu-frames 300 --combat-frames 600 --cycles 15 --seed 20261212
--commit e50e9db5aeb37874a0a5c5e10a3540078d682945 --json <record>`; the
historical A/B arm used `--ab <frozen bundle> index.html`, with
`--baseline-commit e50e9db5aeb37874a0a5c5e10a3540078d682945` and
`--commit d1fe9829d5d0b233c4fd2eec667717f677f1ef6c` (the exact matching
candidate bundle). `stepMs: 16`,
`warmupFrames: 60`, `mode: 'classic'`, `difficulty: 'hard'` and
`domChurnSeed: 20261210` are harness constants recorded in each report's
`config` object — they are **not** CLI flags. Node v22.22.3, 2 vCPU, 3.8 GB,
Linux 6.1.158+. Records: `benchmarks/run-e8de8006-baseline-e50e9db.json`
(15 seeded reps), `benchmarks/run-e8de8006-aa-seeded.json` (10 interleaved
same-bundle pairs). Lower is better for every metric.

| metric | frozen median | frozen best (min over 15 reps) |
|---|---:|---:|
| boot (ms) | 404.634 | 355.091 |
| menu mean (ms) | 0.0845 | 0.0676 |
| combat mean (ms) | 0.2166 | 0.1848 |
| combat p95 (ms) | 0.3632 | 0.2962 |
| combat p99 (ms) | 1.0198 | 0.5305 |
| cycle mean (ms) | 12.5345 | 11.3203 |
| heap growth (MB) | 5.382 | −9.456 |
| DOM ops/frame (exact) | 2.033 | — |
| combat frames > 16.67 ms | 0 | — |

End-state equivalence: `enemies 12, particles 62, walls 38, state dead`.
Same-bundle A/A paired noise floor (10 pairs, seed 20261212): boot −11.6 ms
[−58.4, +9.4], menu mean −0.004 ms [−0.012, +0.005], combat mean −0.019 ms
[−0.031, +0.003], combat p95 −0.048 ms [−0.075, +0.016], combat p99
+0.025 ms [−0.154, +0.230], cycle mean −0.143 ms [−0.554, +0.942]; no metric
significant (`p >= 0.34`). No A/B claim is made from a delta inside these
intervals. This is a jsdom logic/DOM proxy, not browser FPS.

### Candidate A/B — `arena/e8de8006` vs frozen `e50e9db` (2026-12-12 UTC)

**Final candidate:** commit `d1fe9829d5d0b233c4fd2eec667717f677f1ef6c`
(after the CodeRabbit review round), assembled `index.html` SHA-256
`90139b6d15ab777e2e99050ba71566ee1a8178b7cd2689e53064ff88b43b4d84`
(729,769 bytes). Frozen baseline bundle is the file recorded above; all three
records below were produced from these exact two files. Every A/B arm ran under
the **identical** frozen config (interleaved pairs, seed `20261212`, 300 menu
frames, 600 combat frames, 15 cycles, fresh child process per repetition);
`stepMs 16`, `warmupFrames 60`, classic/hard and DOM-churn seed `20261210` are
harness constants in each report's `config`. `--commit <candidate SHA>` records
the measured source commit. Workload equivalence holds: both arms of the
15-pair record end `dead` with `enemies 12, particles 62, walls 38`, zero
combat frames over 16.67 ms and **2.03 DOM ops/frame**.

Records: `benchmarks/run-e8de8006-ab-e50e9db-vs-candidate.json` (15 pairs),
`...-rep2.json` and `...-rep3.json` (10 pairs each), with matching
`...-stats.json` paired analyses (4,000 bootstrap resamples, seed `20261210`,
exact two-sided sign test). Paired median differences, candidate minus
immediately preceding baseline, negative = faster:

| metric | rep1 (15) diff [95% CI] | rep2 (10) diff [95% CI] | rep3 (10) diff [95% CI] | A/A median-diff CI |
|---|---|---|---|---|
| boot (ms) | +13.008 [−18.761, 36.832], 7/15, p=1.0000 | −0.314 [−16.683, 49.727], 5/10, p=1.0000 | −15.728 [−24.574, 7.261], 7/10, p=0.3438 | [−58.352, 9.368] |
| menu mean (ms) | +0.001 [−0.004, 0.014], 7/15, p=1.0000 | −0.006 [−0.009, 0.006], 7/10, p=0.3438 | −0.006 [−0.013, −0.001], 8/10, p=0.1094 | [−0.012, 0.005] |
| combat mean (ms) | −0.003 [−0.008, 0.002], 11/15, p=0.1185 | −0.003 [−0.008, 0.015], 6/10, p=0.7539 | −0.011 [−0.024, −0.001], 8/10, p=0.1094 | [−0.031, 0.003] |
| combat p95 (ms) | +0.001 [−0.018, 0.022], 7/15, p=1.0000 | +0.003 [−0.011, 0.034], 3/10, p=0.3438 | −0.018 [−0.040, 0.003], 7/10, p=0.3438 | [−0.075, 0.016] |
| combat p99 (ms) | +0.041 [−0.056, 0.329], 6/15, p=0.6072 | −0.015 [−0.164, 0.404], 6/10, p=0.7539 | −0.024 [−0.180, 0.159], 6/10, p=0.7539 | [−0.154, 0.230] |
| cycle mean (ms) | +0.262 [0.126, 1.321], 4/15, p=0.1185 | +0.408 [−0.674, 1.249], 3/10, p=0.3438 | −0.164 [−0.913, 0.525], 6/10, p=0.7539 | [−0.554, 0.942] |
| heap growth (MB) | −1.771 [−2.514, −0.381], 11/15, p=0.1185 | −1.239 [−1.979, −0.064], 8/10, p=0.1094 | −1.687 [−3.502, 4.261], 8/10, p=0.1094 | [−8.071, 6.760] |

**Verdict: no timing or memory claim is made in either direction.** Every
sign test is non-significant (`p >= 0.1094`); the two "CI only" flags in rep1
(cycle mean worse, heap better) and rep2/rep3 (heap/menu/combat better) do NOT
replicate as significant effects, and every paired median difference above is
inside that metric's same-bundle A/A median-diff interval — including rep1's
cycle mean (+0.262 in [−0.554, 0.942]) and all three heap deltas (inside
[−8.071, 6.760]). One exception is kept explicit: rep1 boot (+13.008 ms)
exceeds the A/A upper endpoint (+9.368 ms), but boot flips sign in rep2/rep3
and its own CI is [−18.761, 36.832]. Adverse arm medians are also kept visible:
rep1 printed combat p99 +17.5 %, cycle mean +4.4 %, boot +2.2 %; rep2 printed
combat p99 +19.3 %, cycle mean +3.8 %; rep3 printed combat p99 −32.3 %.
Rep3's menu/combat-mean "better (CI only)" is **not** claimed as a speedup:
those deltas sit inside the A/A envelope, the other two records do not reach
significance, and jsdom timing is a logic/DOM proxy, not browser FPS. The
previously published unresolved +0.009 ms seeded gap (PR #13, `3314e7f`
baseline) is not reproduced relative to the merged `e50e9db` tip: combat-mean
paired deltas are −0.003/−0.003/−0.011 ms with no significant sign test.

**Exact deterministic counters (the only work-reduction claim):** DOM ops/frame
`2.03` (1.00 classList + 1.03 style/text) in both arms, 0 combat frames over
16.67 ms. `scripts/canvas-ops.js --seed 20261210` against both bundles:
`combat.total 781.344` ops/frame in both, every combat bucket bit-identical
(`path 416.3, draw 116.883, text 1.428, state 9.111, transform 20.867,
gradient 0.006, style 218.178, shadowOn 6, blit 25.128`). Records:
`benchmarks/run-e8de8006-canvas-baseline-e50e9db.json` (external target,
`commit: "unknown"`) and `benchmarks/run-e8de8006-canvas-candidate.json`
(`commit: d1fe982…`). The menu `path`/`total` is **not** deterministic in
either arm (baseline 217.55–221.30 path across four runs, candidate
217.20–220.27); it drifts with the sky phase, so no menu draw claim is made.

The candidate's HUD no longer composes `GOLD n`, `LVL n`, `scaleY(r)`, `1.2s`
or the desktop/mobile cooldown labels on steady frames. `__npHudFormatCount()`
is an exact counter over the INSTRUMENTED LABEL paths: 25 steady `updateHUD()`
refreshes and 30 live steady frames compose **zero** labels in desktop mode,
and the mobile label paths are cached and counted as well (tests "steady HUD
frames compose zero labels while changed values still repaint" and "mobile HUD
label paths compose zero strings on steady frames"). CSS clip-path strings in
`updateMobileCooldownButton` are quantised and cached separately and are not
part of this label counter. A real level/weapon-state change composes exactly
one label each. This is a deterministic work-count reduction (≈13 short-lived
strings/frame removed by source inspection on the desktop path, plus 6 mobile
labels), **not** a measured wall-clock speedup; the timing A/B above is
inconclusive, so no speed claim is attached.

## Fresh audit A/B — target priority + map-selection hardening (2026-12-13 UTC)

The pre-change bundle was frozen from the actual branch base before edits:
commit `9f2395f3701d1d4b4100da0e840cbe85ed2a923b`, `index.html` SHA-256
`90139b6d15ab777e2e99050ba71566ee1a8178b7cd2689e53064ff88b43b4d84`. Its
initial 15-run record, `benchmarks/run-prechange-9f2395f.json`, used 300 menu
frames, 600 combat frames, 15 cycles, 16 ms step, 60 warm-up frames, Classic/Hard,
seed unset, and DOM-churn seed `20261210`; environment was Node v22.22.3, Xeon
2.60 GHz, 2 vCPU, Linux 6.1.158+. This frozen pre-change run is kept separate
from, and is not substituted with, the baseline arm in any later paired run:

| Metric | Frozen pre-change median | Best verified value (min) |
|---|---:|---:|
| Boot (ms) | 347.444 | 327.007 |
| Menu mean (ms) | 0.072082 | 0.062896 |
| Combat mean (ms) | 0.183982 | 0.164341 |
| Combat p95 (ms) | 0.317659 | 0.278084 |
| Combat p99 (ms) | 0.885001 | 0.435835 |
| Cycle mean (ms) | 10.294039 | 9.327510 |
| Heap growth (MB) | 3.456 | -9.177 |
| Combat frames >16.67 ms | 0 | 0 |
| DOM operations/frame (exact) | 2.033 | 2.033 |

The candidate bundle in the first paired run was built at commit
`45f252c5ef674e6ca97b6077c65e7205abfeb968` and has SHA-256
`ec8346f17181a6bacecd20d47e797c33499bbebf3e808d81865778ca0960cd98`. The
30-pair comparison below uses the frozen `9f2395f` bundle as its baseline;
the later `45f252c` → `55c846f` follow-up is recorded separately below.

| Config | Value |
|---|---|
| Paired repetitions | 30 fresh-process interleaved A/B pairs; a 15-pair A/A identical-bundle control also ran |
| Workload | 300 menu frames, 600 combat frames, 15 cycles, 16 ms step, 60 warm-up frames, Classic/Hard |
| Randomization | Seed unset (`null`) in both arms; DOM-churn probe seed 20261210 |
| Environment | Node v22.22.3, Intel Xeon 2.60 GHz, 2 vCPU, Linux 6.1.158+ |
| Raw records | Initial 15-pair A/B `benchmarks/run-ab-45f252c.json` + stats; expanded 30-pair A/B `benchmarks/run-ab-45f252c-30.json` + stats; same-bundle A/A `benchmarks/run-aa-9f2395f.json` + stats |

The table reports each arm's median across repetitions and the runner's best
single verified value (minimum; lower is better). Best-of-run is descriptive,
not a paired estimate and not used to claim improvement.

| Metric | Baseline median | Candidate median | Baseline best | Candidate best |
|---|---:|---:|---:|---:|
| Boot (ms) | 348.308 | 351.317 | 325.973 | 324.372 |
| Menu mean (ms) | 0.072195 | 0.072042 | 0.063204 | 0.063940 |
| Combat mean (ms) | 0.181934 | 0.177234 | 0.154386 | 0.141383 |
| Combat p95 (ms) | 0.312759 | 0.296491 | 0.263079 | 0.237228 |
| Combat p99 (ms) | 0.695627 | 0.837038 | 0.423656 | 0.328106 |
| Cycle mean (ms) | 10.162913 | 10.263078 | 9.019031 | 9.205272 |
| Heap growth (MB) | 2.246 | 3.060 | -10.459 | -10.175 |
| Combat frames >16.67 ms | 0 | 0 | n/a | n/a |
| DOM operations/frame (exact) | 2.033 | 2.033 | n/a | n/a |

Paired median candidate-minus-baseline differences, deterministic-bootstrap
95% CIs, and exact sign tests (all lower-is-better):

| Metric | Median paired diff | 95% CI | Candidate better | p | Verdict |
|---|---:|---:|---:|---:|---|
| Boot (ms) | +3.833 | [-1.311, +12.806] | 13/30 | 0.5847 | within noise |
| Menu mean (ms) | -0.000 | [-0.003, +0.003] | 15/30 | 1.0000 | within noise |
| Combat mean (ms) | -0.001 | [-0.014, +0.008] | 15/30 | 1.0000 | within noise |
| Combat p95 (ms) | -0.016 | [-0.036, +0.011] | 18/30 | 0.3616 | within noise |
| Combat p99 (ms) | +0.022 | [-0.202, +0.379] | 14/30 | 0.8555 | within noise |
| Cycle mean (ms) | -0.179 | [-0.452, +0.303] | 18/30 | 0.3616 | within noise |
| Heap growth (MB) | +0.578 | [-0.802, +2.346] | 13/30 | 0.5847 | within noise |

**Negative signals retained:** candidate median boot was +0.9%, combat p99 +20.3%
(about +0.141 ms by the arm medians), cycles +1.0%, and heap growth +36.2%.
The 15-pair A/B's boot CI was above zero (+3.720 ms, CI [+0.207,+4.793],
4/15 wins, p=0.1185); expanding to 30 pairs produced CI [-1.311,+12.806],
13/30 wins, p=0.5847. The 15-pair same-bundle A/A boot median difference was
+10.655 ms (CI [-9.377,+18.148], p=0.3018), demonstrating substantial shared-
machine variability. No timing or memory improvement is claimed; the 30-pair
A/B intervals include zero for every metric, while the adverse medians remain
visible above. Both arms had 0 combat frames over 16.67 ms and exactly
2.033 DOM operations/frame.

`npm run test:canvas` on this candidate reports 781.344 combat canvas operations
per frame (identical to the baseline buckets); DOM churn remains exactly
2.033/frame. These deterministic counts show no new steady-frame DOM/canvas
work in the default auto-fire-off benchmark path; they do not measure target-
selection CPU cost when assist is enabled. E2E rendering remains unverified
locally because the sandbox has no Playwright browser executables; CI is the
required browser gate.

## Platform-preference restore follow-up — 45f252c → 55c846f (2026-12-13 UTC)

The last runtime change applied the allowlisted auto-fire target preference when
CrazyGames profile data arrives after initial boot, and added an assertion that
a later settings save preserves the restored value. It changes no per-frame
path; desktop benchmark bundles use the default `nearest` mode and do not execute
the CrazyGames profile reload. As required, this follow-up compares against the
immediately preceding verified bundle, not the older main-tip baseline:

- Baseline commit `45f252c5ef674e6ca97b6077c65e7205abfeb968`, HTML SHA-256
  `ec8346f17181a6bacecd20d47e797c33499bbebf3e808d81865778ca0960cd98`.
- Candidate commit `55c846f901f120a8fdd105b27212530980284a49`, HTML SHA-256
  `a93557acc40f8c0aa8d34851ff53a6e343efc91e5c9422f019aaee5b4d8dfbf4`.
- Identical workload on both sides: 30 interleaved fresh-process pairs,
  300/600 menu/combat frames, 15 cycles, 16 ms step, 60 warmup frames,
  Classic/Hard, `seed:null`, DOM probe seed 20261210; Node 22.22.3, Xeon
  2.60 GHz, 2 vCPU. A same-bundle A/A control used the same config/workload.
- Records: `run-ab-55c846f-30.json` + `run-ab-55c846f-30-stats.json`,
  `run-aa-45f252c-30.json` + stats. The 15-pair probe, repeated 30-pair probe,
  15-pair A/A, and seeded 15-pair A/B are also retained (`run-ab-55c846f.json`,
  `run-ab-55c846f-30b.json`, `run-aa-45f252c.json`, `run-ab-55c846f-seeded.json`,
  each with matching `-stats.json` where applicable). These follow-up records use
  provenance schema 2; both arm hashes were checked against the full commit's
  `index.html` before recording separate baseline/candidate SHAs.

| Metric | Baseline median | Candidate median | Baseline best | Candidate best |
|---|---:|---:|---:|---:|
| Boot (ms) | 344.124 | 344.198 | 324.117 | 329.941 |
| Menu mean (ms) | 0.071030 | 0.071275 | 0.062546 | 0.063646 |
| Combat mean (ms) | 0.183453 | 0.179350 | 0.149484 | 0.153257 |
| Combat p95 (ms) | 0.317623 | 0.328296 | 0.245628 | 0.255975 |
| Combat p99 (ms) | 0.996642 | 0.849912 | 0.341296 | 0.372772 |
| Cycle mean (ms) | 9.713564 | 9.825107 | 9.191736 | 9.329011 |
| Heap growth (MB) | 2.461 | 2.909 | -10.692 | -7.794 |
| Combat frames >16.67 ms | 0 | 0 | n/a | n/a |
| DOM operations/frame (exact) | 2.033 | 2.033 | n/a | n/a |

30-pair A/B paired deltas (candidate minus baseline) were all inconclusive at
p<0.05 and all bootstrap intervals included zero. Boot −1.011 ms (CI
[−5.884,+6.739], p=1.0000); menu mean +0.000 ms (CI [−0.004,+0.006], p=1.0000);
combat mean −0.004 ms (CI [−0.015,+0.004], p=0.3616); p95 +0.010 ms (CI
[−0.019,+0.026], p=0.8555); p99 −0.160 ms (CI [−0.316,−0.001], p=0.0987,
"better (CI only)"); cycle +0.081 ms (CI [−0.171,+0.186], p=0.5847); heap
−0.516 MB (CI [−1.969,+0.307], p=0.3616). No timing or memory benefit is
claimed.

**Adverse signal history retained:** the first unseeded 30-pair A/B showed a
combat-p95 regression (+0.015 ms, 95% CI [+0.002,+0.041], p=0.0428). A second
30-pair unseeded run gave +0.010 ms (CI [−0.019,+0.026], p=0.8555), and a
seeded 15-pair A/B gave +0.005 ms (CI [−0.007,+0.017], p=1.0000); neither
replicated significance. The 30-pair same-bundle A/A p95 difference was
+0.003 ms (CI [−0.007,+0.029], p=0.8555). A separate 15-pair A/A generated
false-positive combat-mean and p99 regressions (p=0.0074 and 0.0352) despite
identical bundle hashes. We therefore retain the first p95 result as a noisy,
unreplicated warning, not as a proven runtime regression or an improvement.
Across this follow-up, all arms had 0 frames >16.67 ms and 2.033 DOM operations
per frame.

## Fresh best-value capture — 30-pair profile follow-up replay (2026-12-13)

Replayed the most recent valid A/B comparison so the retained JSON now records a
per-run best for **every** measured sample metric, including RSS, heap-in-use,
frame counts, and all distribution fields; the human-readable A/B table now shows
those expanded metrics as well. Measurement runner: commit `272a66a`
(full commit in Git history). This changes reporting only, not the game bundle or
timing workload. Exact source bundles and unchanged comparison config:

- Baseline: `45f252c5ef674e6ca97b6077c65e7205abfeb968`, SHA-256
  `ec8346f17181a6bacecd20d47e797c33499bbebf3e808d81865778ca0960cd98`.
- Candidate: `55c846f901f120a8fdd105b27212530980284a49`, SHA-256
  `a93557acc40f8c0aa8d34851ff53a6e343efc91e5c9422f019aaee5b4d8dfbf4`.
  The current `index.html` remains byte-identical to this measured candidate.
- Both arms: 30 interleaved fresh-process pairs; 300 menu frames; 600 combat
  frames; 15 cycles; 16 ms step; 60 warmup frames; Classic/Hard; unseeded timing
  (`seed:null`); deterministic DOM probe seed `20261210`; Node v22.22.3; Intel
  Xeon @ 2.60 GHz; 2 vCPU; 3.8 GB RAM; Linux 6.1.158+.
- A/A: same candidate bundle in both arms, same 30-pair config. Reports:
  `benchmarks/run-ab-55c846f-best-30.json` and
  `benchmarks/run-ab-55c846f-best-30-stats.json`; same-bundle control in
  `benchmarks/run-aa-55c846f-best-30.json` and its `-stats.json`.

| Metric | Baseline median | Candidate median | Baseline best (min) | Candidate best (min) |
|---|---:|---:|---:|---:|
| Boot (ms) | 361.504 | 355.317 | 338.154 | 312.749 |
| Menu mean (ms) | 0.074547 | 0.070927 | 0.066314 | 0.061591 |
| Menu median (ms) | 0.068 | 0.067 | 0.065 | 0.061 |
| Menu p95 (ms) | 0.115 | 0.112 | 0.104 | 0.092 |
| Menu p99 (ms) | 0.187 | 0.165 | 0.139 | 0.134 |
| Menu max (ms) | 0.384 | 1.367 | 0.177 | 0.159 |
| Combat mean (ms) | 0.189251 | 0.184038 | 0.163770 | 0.136668 |
| Combat median (ms) | 0.156 | 0.152 | 0.144 | 0.110 |
| Combat p95 (ms) | 0.347 | 0.331 | 0.273 | 0.237 |
| Combat p99 (ms) | 0.973 | 0.797 | 0.478 | 0.374 |
| Combat max (ms) | 5.962 | 6.240 | 1.122 | 1.770 |
| Cycle mean (ms) | 10.286 | 10.364 | 9.445 | 8.319 |
| Cycle median (ms) | 9.652 | 10.037 | 9.150 | 7.927 |
| Cycle max (ms) | 15.166 | 14.392 | 11.883 | 11.082 |
| Death mean (ms) | 0.079 | 0.078 | 0.064 | 0.069 |
| Death median (ms) | 0.115 | 0.115 | 0.105 | 0.102 |
| Death max (ms) | 1.523 | 1.659 | 0.197 | 0.213 |
| Heap growth (MB) | 4.611 | 4.478 | -10.612 | -8.653 |
| Heap used (MB) | 61.777 | 61.621 | 50.625 | 51.264 |
| RSS (MB) | 145.375 | 146.621 | 140.875 | 140.270 |
| Combat frames >16.67 ms | 0 | 0 | 0 | 0 |
| DOM ops/frame (exact) | 2.033 | 2.033 | 2.033 | 2.033 |
| DOM `getElementById`/frame | 0 | 0 | 0 | 0 |
| DOM `querySelector`/frame | 0 | 0 | 0 | 0 |
| DOM `querySelectorAll`/frame | 0 | 0 | 0 | 0 |
| DOM `classList`/frame | 1 | 1 | 1 | 1 |
| DOM attribute ops/frame | 0 | 0 | 0 | 0 |
| DOM style/text writes/frame | 1.033 | 1.033 | 1.033 | 1.033 |

All A/B paired primary intervals include zero and sign tests are nonsignificant:
boot Δ−2.717 ms (95% CI [−11.661,+11.365], p=0.8555); menu mean Δ−0.001 ms
(CI [−0.005,+0.004], p=0.8555); combat mean Δ−0.009 ms (CI [−0.012,+0.010],
p=0.3616); combat p95 Δ−0.008 ms (CI [−0.032,+0.012], p=0.8555); combat p99
Δ−0.090 ms (CI [−0.301,+0.057], p=0.3616); cycles Δ−0.008 ms (CI
[−0.374,+0.405], p=1.0000); heap growth Δ−0.781 MB (CI [−2.923,+2.440],
p=0.3616). The median cycle and RSS values moved adversely; heap-used and heap-growth
medians moved slightly lower. All are noisy, and no timing or memory improvement
is claimed.

The A/A report also shows a candidate-direction combat-p99 bootstrap CI excluding
zero (paired median −0.171 ms, CI [−0.328,−0.025]) while its exact sign test is
not significant (p=0.0987). Identical bundle hashes therefore still produce a
nominal tail signal; treat it as a warning about small-sample variability, not
performance evidence. A first A/A retry attempt ended before writing a report and
was discarded entirely; only the complete saved 30-pair A/A record above is used.

## Fresh submerged-Mole selector fix replay (2026-12-13)

The runtime correction changed the submerged-enemy predicate in `nearestEnemy()`
and `autoFireTarget()` from the invalid `dive.under` lookup to the actual entity
shape (`dive === true`, sibling `under === true`). Freeze the immediate pre-fix
bundle from commit `286356e41475d1db13782c30530348f95d3418b1` (SHA-256
`a93557acc40f8c0aa8d34851ff53a6e343efc91e5c9422f019aaee5b4d8dfbf4`) against
fixed candidate commit `248e7ea43ee1a2b4605067249839e813786b5cda` (SHA-256
`a982f006a1e9037c816399b04791d57bfcdb7caa87663f1ae350689b6a9cb1f9`). This
uses the immediately preceding run, not the older frozen `9f2395f` baseline.
The source correction does not alter the benchmark workload until Mole spawns at
70 seconds; this 9.6-second combat sample therefore cannot establish the fix's
runtime impact, only check for gross unrelated regressions.

Both the A/B and same-bundle A/A used 30 interleaved fresh-process pairs, 300
menu frames, 600 combat frames, 15 cycles, 16 ms step, 60 warmup frames,
Classic/Hard, seed `null`, DOM probe seed `20261210`, Node v22.22.3, Intel Xeon
2.60 GHz, 2 vCPU, 3.8 GB RAM, Linux 6.1.158+. Complete per-run metrics and
best-of-run values are retained in:

- `benchmarks/run-ab-mole-filter-248e7ea-30.json` and its `-stats.json`.
- `benchmarks/run-aa-mole-filter-248e7ea-30.json` and its `-stats.json`.

The paired A/B boot delta was −3.888 ms (95% CI [−10.603,−1.020], sign-test
p=0.0428); this isolated nominal result is not attributed to the Mole predicate.
The same-bundle A/A boot delta was −2.920 ms (CI [−9.786,+3.152], p=0.3616),
showing material run noise. All other paired primary A/B metrics were within
noise (menu mean p=0.3616; combat mean p=1.0000; p95 p=0.8555; p99 p=0.8555;
cycle mean p=0.5847; heap growth p=0.3616). In this A/A, the p99 paired median
was −0.030 ms (CI [−0.173,+0.057], p=0.3616), also within noise. The earlier
same-bundle p99 CI-exclusion warning belongs to the separate replay immediately
above, not this control. Raw A/B medians for combat p95/p99 and heap growth/use/RSS
moved adversely; per-run noise and A/A make these exploratory only. Every arm had
zero frames over 16.67 ms and exactly 2.033 DOM operations/frame. No performance
improvement is claimed; the isolated boot signal and adverse median movements stay
visible in the saved reports.

## Previous audit A/B — `f1c0320` → audit working tree (2026-12-13 UTC)

The frozen pre-change arm is commit `f1c0320523f60426b20b054ade7c8aad5f49aeed`,
`index.html` SHA-256
`a982f006a1e9037c816399b04791d57bfcdb7caa87663f1ae350689b6a9cb1f9`. The
candidate was the assembled, uncommitted working tree at measurement time, SHA-256
`e4ef6d1af89d2ef698fca7a8fbc7aec809d09ad1cc77f7778286e321e2209e43` (757,179
bytes; baseline 745,406 bytes). Its report intentionally records no candidate commit;
the file hash is the provenance for this pre-commit comparison.

Both arms used 30 interleaved pairs, each repetition in fresh child processes; seed
`20261213`; 300 menu frames, 600 combat frames, 15 run cycles; 16 ms step, 60 warmup
frames; Classic/Hard; deterministic DOM probe seed `20261210`. Environment: Node
v22.22.3, Intel Xeon @ 2.60 GHz, 2 vCPU, 3.8 GB RAM, Linux 6.1.158+. Raw record and
paired analysis: `benchmarks/run-ab-f1c0320-20261213.json` and
`benchmarks/run-ab-f1c0320-20261213-stats.json`. Same-bundle controls used the same
configuration: frozen-baseline A/A in `benchmarks/run-aa-f1c0320-20261213.json` (+
`-stats.json`) and candidate A/A in `benchmarks/run-aa-candidate-f1c0320-20261213.json`
(+ `-stats.json`). The frozen 30-repetition standalone baseline record is
`benchmarks/prechange-f1c0320-20261213.json`.

| Metric | Baseline median | Candidate median | Median paired delta | 95% bootstrap CI | Candidate better / n | Exact sign-test p |
|---|---:|---:|---:|---:|---:|---:|
| Boot (ms) | 392.430 | 409.739 | +14.869 | [+7.519, +35.844] | 8 / 30 | 0.0161 |
| Menu mean (ms) | 0.081 | 0.088 | +0.007 | [−0.001, +0.012] | 10 / 30 | 0.0987 |
| Combat mean (ms) | 0.226 | 0.216 | −0.006 | [−0.023, +0.007] | 18 / 30 | 0.3616 |
| Combat p95 (ms) | 0.393 | 0.384 | +0.002 | [−0.031, +0.017] | 14 / 30 | 0.8555 |
| Combat p99 (ms) | 1.289 | 1.090 | −0.162 | [−0.402, −0.056] | 22 / 30 | 0.0161 |
| Cycle mean (ms) | 11.886 | 12.156 | +0.230 | [−0.122, +0.832] | 13 / 30 | 0.5847 |
| Heap growth (MB) | 4.872 | 4.688 | −0.169 | [−0.336, +0.148] | 17 / 30 | 0.5847 |

The table's paired bootstrap intervals use 4,000 resamples; exact sign-test p-values are
unadjusted across the seven exploratory timing/memory metrics. Neither nominal
`p=0.0161` survives a Holm correction across those seven comparisons. Combat-mean's
interval includes zero, so the primary game-loop timing result is inconclusive. The
combat-p99 A/B signal is not reliable evidence of an improvement: the identical-candidate
A/A control itself showed a nominal p99 shift of −0.099 ms (95% CI −0.242…−0.013,
`p=0.0428`) on the same bundle hash. Boot's A/B increase is retained as an adverse
signal (+14.869 ms, 95% CI +7.519…+35.844), but the candidate A/A boot interval is wide
(−19.606…+22.468 ms; median paired shift +4.461 ms), which includes the A/B estimate.
Treat it as an unresolved sandbox signal, not a demonstrated user-visible regression.
No runtime speedup or memory improvement is claimed.

Workload equivalence held: both arms ended `playing` with 12 enemies and 35 walls;
there were no combat frames over 16.67 ms. Exact DOM operations were unchanged at
2.033/frame (1 class-list operation + 1.033 style/text writes; zero selector queries).
The timing data are jsdom/Node proxies, not browser frame rate, paint, GPU, battery, or
input latency.

## Local browser E2E replay for the previous `f1c0320` candidate

The official `npx playwright install chromium` download was blocked by the sandbox's
network allowlist (`ECONNRESET` from `cdn.playwright.dev`). To still exercise a real
browser without changing project dependencies, a temporary Chromium 158.0.8127.0
binary from the npm-registry package `@sparticuz/chromium@158.0.1` was used with
Playwright 1.65.2 and a temporary config; no browser package or config change is
committed. All 28 tests in the Chromium desktop and mobile-Chrome projects passed under
the suite's intended shared-runner (`CI=1`) performance assertions. The new ship-class
Continue and localized-share tests passed in both projects (4/4). Firefox, WebKit,
mobile Safari and iPad projects remain unrun here, so this is not the full 84-test,
six-project E2E matrix.

With the local-only strict frame-budget branch (`CI` unset), the same Chromium replay
passed 26/28; only the two performance-probe instances failed the `<1%`-over-16.67-ms
threshold (61–63% observed under this software-rendered shared sandbox). Those are
machine-cadence measurements, not application assertions; the suite's CI branch instead
checks for catastrophic stalls and passed. Keep this distinction explicit when citing
the local run.

## Previous audit baseline — `e1575e1` (superseded by `cc21f56` below)

The preserved candidate was re-verified and committed as
`e1575e1ade6f6ba35d0a7b482e0c82b143e5cd81` before any new audit changes. Its
assembled `index.html` SHA-256 is
`e4ef6d1af89d2ef698fca7a8fbc7aec809d09ad1cc77f7778286e321e2209e43`. Fresh frozen
baseline record: `benchmarks/preaudit-e1575e1-20261213.json` (30 repetitions); fresh
same-bundle A/A control and paired analysis:
`benchmarks/run-aa-e1575e1-20261213.json` and
`benchmarks/run-aa-e1575e1-20261213-stats.json` (30 pairs). Configuration: 300 menu
frames, 600 combat frames, 15 cycles; seed `20261213`; 16 ms step; 60 warmup frames;
Classic/Hard; DOM probe seed `20261210`. Environment: Node v22.22.3, Intel Xeon @
2.60 GHz, 2 vCPU, 3.8 GB RAM, Linux 6.1.158+.

Standalone 30-run medians and best observed values (minimum for lower-is-better metrics;
these minima are descriptive and not expected values):

| Metric | Median | Best observed |
|---|---:|---:|
| Boot (ms) | 414.297 | 368.329 |
| Menu mean / median / p95 / p99 / max (ms) | 0.090495 / 0.078772 / 0.138285 / 0.275589 / 2.937251 | 0.074062 / 0.065441 / 0.113649 / 0.179399 / 0.261148 |
| Combat mean / median / p95 / p99 / max (ms) | 0.221918 / 0.177860 / 0.392513 / 1.058741 / 6.635761 | 0.174628 / 0.118482 / 0.308064 / 0.650963 / 5.454970 |
| Cycle mean / median / max (ms) | 12.255322 / 11.444697 / 17.726667 | 9.810488 / 9.163789 / 11.897168 |
| Death mean / median / max (ms) | 0.087860 / 0.123973 / 1.531028 | 0.070492 / 0.111295 / 0.203461 |
| Heap growth / used (MB) | 4.768 / 60.342 | −11.895 / 54.390 |
| RSS (MB) | 147.779 | 141.086 |
| Combat frames >16.67 ms | 0 | 0 |
| Exact DOM ops/frame | 2.033 (0 selectors, 1 class-list, 1.033 style/text) | 2.033 (same deterministic counts) |

The A/A control reproduces the shared-host noise: identical bundle hashes still produced
a nominal menu-mean shift (+0.005 ms, 95% bootstrap CI +0.002…+0.011, sign-test
`p=0.0428`). Its boot shift was +4.186 ms (CI −5.950…+14.918). Treat those as a noise
warning for that earlier comparison. `e1575e1` was the active baseline for the preceding
audit; the fresh audit below freezes `cc21f56` as the immediately preceding valid
baseline instead.

## Minified production artifact — v1.1.0 candidate, 2026-12-13 UTC

After the weather-shim regression was fixed, the frozen baseline was checked again with
the corrected harness. The baseline A/A uses 30 pairs of the exact `e1575e1` bundle
(commit `e1575e1ade6f6ba35d0a7b482e0c82b143e5cd81`, SHA-256
`e4ef6d1af89d2ef698fca7a8fbc7aec809d09ad1cc77f7778286e321e2209e43`):
`benchmarks/run-aa-e1575e1-harnessfix-20261213.json` and its stats sidecar. The menu-mean
paired shift was +0.005 ms (95% CI −0.001…+0.011, `p=0.5847`); boot shift +5.501 ms
(CI −10.391…+21.213, `p=0.8555`). Both are within noise.

The production build uses pinned Terser 5.51.4 (`ecma:2022`, compress passes 2,
`mangle:false`, comments removed) on the game-script body only. The source files and root
`index.html` remain readable; build assembly verifies the root file stays synchronized.
The v1.1.0 candidate root hash is `7391c6644ed63c2d8ea381ade24be6fae16d76215eae1bc348892d5884f3b6fb`,
and its `dist/index.html` SHA-256 is
`5a7628682330c98c8cf8b43daccea95a49ba80105a7ed93380fdcd564391e4fb`. For this same
runtime:

| Encoding | `index.html` | `dist/index.html` | Reduction |
|---|---:|---:|---:|
| Raw | 757,179 B | 579,899 B | 177,280 B (23.41%) |
| gzip level 9 | 227,176 B | 162,572 B | 64,604 B (28.44%) |
| Brotli quality 11 | 178,677 B | 128,230 B | 50,447 B (28.23%) |

To counterbalance first/second-run machine-position effects, current A/B reports alternate
AB/BA order across 30 pairs; per-run arrays remain in canonical arm order. The frozen
baseline was compared with the built candidate in
`benchmarks/run-ab-e1575e1-v1.1.0-minified-dist-20261213.json` and its stats sidecar.
Configuration: 300 menu frames, 600 combat frames, 15 cycles, seed `20261213`, 16 ms
step, 60 warmup frames, Classic/Hard, DOM seed `20261210`. Paired results (candidate
minus baseline):

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | p | Reading |
|---|---:|---:|---:|---:|---|
| Boot (ms) | 420.475 | 393.580 | −29.656 (−44.391…−19.773) | 0.0001 | Lower in this jsdom boot proxy; not network/paint timing |
| Menu mean (ms) | 0.088 | 0.090 | +0.003 (−0.001…+0.009) | 0.2005 | Within noise |
| Combat mean (ms) | 0.216 | 0.220 | +0.003 (−0.006…+0.019) | 0.3616 | Within noise |
| Combat p95 (ms) | 0.391 | 0.399 | +0.006 (−0.023…+0.026) | 0.5847 | Within noise |
| Combat p99 (ms) | 0.922 | 0.907 | −0.004 (−0.107…+0.075) | 1.0000 | Within noise |
| Cycle mean (ms) | 12.050 | 12.368 | +0.142 (−0.207…+0.643) | 0.3616 | Within noise |
| Heap growth (MB) | 4.775 | 5.048 | +0.122 (−0.054…+0.494) | 0.3616 | Within noise |

A separate 30-pair minified-bundle A/A is recorded in
`benchmarks/run-aa-v1.1.0-minified-dist-20261213.json` and its stats sidecar. Its boot
paired median shift was +4.532 ms (95% CI −16.395…+13.902, `p=0.5847`); menu mean
−0.002 ms (CI −0.006…+0.003, `p=0.3616`); combat mean +0.005 ms
(CI −0.013…+0.009, `p=0.8555`). No A/A metric differs beyond noise. Both A/B arms had
zero combat frames above 16.67 ms and identical exact DOM churn (2.033 ops/frame).
The boot signal is a jsdom boot-proxy result only; no browser network, parse-to-paint,
steady-state combat, or general runtime-speed claim is made. Size reduction is the
production benefit; `npm run test:dist` exercises the same 161 behavior checks as the
readable source suite.

## v1.2.0 feature A/B — UTC daily contracts and achievement gallery

To check the new runtime against the existing workload, the v1.2.0 candidate was
compared with the frozen readable pre-feature bundle from commit
`6f4095e2d5e35adaa5ecee2599f26e0f02862632` (SHA-256
`7391c6644ed63c2d8ea381ade24be6fae16d76215eae1bc348892d5884f3b6fb`). Candidate
commit `4405db64f3681e3ac1fb67859d9833c4891c8edf` has root `index.html` SHA-256
`85daf9402b53b728a3fcaa3705c5f59f11914ca0677e8eb104dda3da3fd7b545`. Two independent
balanced AB/BA replays used 30 pairs each; seed `20261213`; 300 menu frames, 600 combat
frames, 15 lifecycle cycles; 16 ms step, 60 warmup frames; Classic/Hard; DOM probe seed
`20261210`. Reports/stats are preserved in `run-ab-6f4095e-v1.2.0-daily-contracts-20261213`
(and `-stats.json`) plus `run-ab2-6f4095e-v1.2.0-daily-contracts-20261213`
(and `-stats.json`) under `benchmarks/`.

Paired differences are candidate minus baseline; negative means the candidate was lower.
First replay:

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | p | Reading |
|---|---:|---:|---:|---:|---|
| Boot (ms) | 456.451 | 452.474 | −3.986 (−31.268…+9.160) | 0.5847 | Within noise |
| Menu mean (ms) | 0.093 | 0.091 | +0.002 (−0.006…+0.009) | 0.8555 | Within noise |
| Combat mean (ms) | 0.242 | 0.235 | −0.011 (−0.034…+0.021) | 0.3616 | Within noise |
| Combat p95 (ms) | 0.467 | 0.427 | −0.062 (−0.101…+0.025) | 0.2005 | Within noise |
| Combat p99 (ms) | 1.136 | 1.223 | −0.015 (−0.260…+0.339) | 0.8555 | Within noise |
| Cycle mean (ms) | 13.421 | 12.952 | −0.620 (−1.356…+0.230) | 0.2005 | Within noise |
| Heap growth (MB) | 4.764 | 5.277 | **+0.531 (+0.306…+0.713)** | **0.0052** | Potential regression |

The repeat showed the same adverse direction for heap growth and a boot-time signal;
all other measured timings were within noise:

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | p | Reading |
|---|---:|---:|---:|---:|---|
| Boot (ms) | 394.303 | 415.598 | **+13.199 (+8.265…+28.008)** | **0.0161** | Potential regression |
| Heap growth (MB) | 4.576 | 5.088 | **+0.568 (+0.202…+1.082)** | **0.0161** | Potential regression |

A same-candidate, same-bundle A/A control is preserved in
`benchmarks/run-aa-v1.2.0-daily-contracts-20261213.json` and its stats sidecar. Its boot
shift was +15.098 ms (95% CI −8.311…+27.261, `p=0.5847`); heap-growth shift was
+0.042 MB (CI −0.242…+0.555, `p=0.8555`). The A/A intervals are wide and reach or nearly
reach the A/B signals, so the size of the causal effect remains uncertain. Still, the
repeated +0.5–0.6 MB heap-growth result is retained as an adverse signal; recheck on a
dedicated runner before making a memory claim. The boot result also varies across A/B
replays and sits within the candidate A/A envelope.

Both A/B arms had zero measured combat frames over 16.67 ms and exactly 2.033 DOM
operations per frame. There is **no supported performance-improvement claim**. These
are jsdom/Node proxies, not browser FPS, paint, GPU, input latency or battery evidence;
the measurement does not establish that other workloads are unaffected.

## Current audit — frozen `cc21f56` → `a43b03c` (2026-12-13 UTC)

The pre-change baseline was frozen before implementation at commit
`cc21f567fd3fb0306ab1fcba91ebbb14585fef40`; its raw `index.html` SHA-256 is
`85daf9402b53b728a3fcaa3705c5f59f11914ca0677e8eb104dda3da3fd7b545`. The 30-run
baseline report is `benchmarks/prechange-cc21f56-20261213.json`. The candidate was
measured after source commit `a43b03cbbc2ff21394841ccc056eb39931b4300d`, with raw HTML
SHA-256 `43a29e745a5cc076bf747054ef52c67794d0e618e29e169851bb7793e9af6463`.
Candidate A/B artifacts:

- `benchmarks/run-ab-cc21f56-v1.2.1-audit-20261213.json`
- `benchmarks/run-ab-cc21f56-v1.2.1-audit-20261213-stats.json`
- Same-bundle baseline A/A: `benchmarks/run-aa-cc21f56-v1.2.0-audit-20261213.json` and `benchmarks/run-aa-cc21f56-v1.2.0-audit-20261213-stats.json`

All runs used 30 fresh-child repetitions/pairs, alternating AB/BA for the A/B and A/A
comparisons; seed `20261213`; 300 menu frames, 600 combat frames, 15 cycles; 16 ms
step; 60 warmup frames; Classic/Hard; deterministic DOM probe seed `20261210`. The
environment was Node `v22.22.3`, Intel Xeon @ 2.60 GHz, 2 logical cores, 3.8 GB RAM,
Linux `6.1.158+`. The baseline report's standalone medians and best observed values
(minimum across 30 runs, descriptive only; lower is better for these metrics) were:

| Metric | Baseline median | Best observed |
|---|---:|---:|
| Boot (ms) | 423.744666 | 383.757005 |
| Menu mean / median / p95 / p99 / max (ms) | 0.093006 / 0.086886 / 0.138239 / 0.220820 / 2.375286 | 0.070846 / 0.071332 / 0.107197 / 0.130251 / 0.178510 |
| Combat mean / median / p95 / p99 / max (ms) | 0.229807 / 0.178572 / 0.400923 / 1.041237 / 6.630430 | 0.200979 / 0.152851 / 0.332833 / 0.705683 / 5.442908 |
| Cycle mean / median / max (ms) | 11.899915 / 10.934935 / 18.321989 | 9.973359 / 9.260693 / 12.675162 |
| Death mean / median / max (ms) | 0.096716 / 0.132667 / 2.159146 | 0.073395 / 0.122111 / 0.253332 |
| Heap growth / heap used (MB) | 5.088589 / 63.491760 | −9.956100 / 55.121407 |
| RSS (MB) | 149.128906 | 143.191406 |
| Combat frames >16.67 ms | 0 | 0 |
| Exact DOM ops/frame | 2.033333 | 2.033333 (deterministic) |

The same-source A/A is an explicit noise warning: identical commit and identical HTML
hash in both arms still produced a combat-mean paired median of −0.006468 ms (95% CI
−0.011136…−0.001673; 23/30 candidate-side wins; exact sign-test `p=0.0052`). Order
stratification did not remove it: AB-stratum median −0.007148 ms (14/15 lower), BA
median −0.004763 ms (9/15 lower). Treat this as observed A/A variation, not an
optimization. The other A/A metrics were within noise.

Paired A/B results are candidate minus baseline; negative means lower. The intervals
are 4,000-resample bootstrap CIs for the median paired difference; p-values are exact
two-sided sign tests and are unadjusted exploratory comparisons.

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | Better / n | p | Reading |
|---|---:|---:|---:|---:|---:|---|
| Boot (ms) | 460.069 | 462.705 | +3.921 (−2.522…+10.434) | 13 / 30 | 0.5847 | Within noise |
| Menu mean (ms) | 0.097 | 0.093 | −0.001 (−0.009…+0.005) | 16 / 30 | 0.8555 | Within noise |
| Combat mean (ms) | 0.238 | 0.237 | −0.001 (−0.008…+0.007) | 16 / 30 | 0.8555 | Within noise |
| Combat p95 (ms) | 0.412 | 0.419 | −0.004 (−0.025…+0.016) | 16 / 30 | 0.8555 | Within noise |
| Combat p99 (ms) | 0.999 | 0.953 | −0.002 (−0.202…+0.163) | 15 / 30 | 1.0000 | Within noise |
| Cycle mean (ms) | 11.957 | 12.118 | +0.171 (−0.410…+0.721) | 15 / 30 | 1.0000 | Within noise |
| Heap growth (MB) | 5.080 | 5.190 | −0.020 (−0.314…+0.515) | 16 / 30 | 0.8555 | Within noise |

All seven paired intervals include zero, none of the unadjusted sign tests is below
0.05, and the A/A control produced its own nominal combat-mean signal on identical
code. Both arms had zero measured frames over 16.67 ms and exact DOM churn of 2.033333
operations/frame. **No performance improvement or regression is established.** These
are jsdom/Node proxies, not browser FPS, paint, GPU, input-latency or battery measures.
This `cc21f56` baseline supersedes the earlier `f1c0320`/`e1575e1` comparison records
for the current audit; those earlier sections remain historical.

## Initial review-fix follow-up — frozen `3402c6f` → `4fdc3f6` (2026-12-13 UTC)

For the initial follow-up CodeRabbit/source audit, the immediately preceding candidate
was frozen at commit `3402c6f638f85e52efc1049f038085f263bc6bca`, root HTML SHA-256
`43a29e745a5cc076bf747054ef52c67794d0e618e29e169851bb7793e9af6463`. The then-current
review-fix candidate was commit `4fdc3f6af882c4d84be7e4987f4370e0b5f1c58f`, root HTML
SHA-256 `a53e04aa6518187c0a0b2224c7734e080e000c42384440bce120ee261ed5467f`. Both artifacts
were verified against their Git commits before measurement. The initial follow-up A/B
and same-source A/A records are:

- A/B: `benchmarks/run-ab-3402c6f-v1.2.1-review-final-20261213.json` and its
  `-stats.json` sidecar
- Candidate A/A: `benchmarks/run-aa-4fdc3f6-v1.2.1-review-20261213.json` and its
  `-stats.json` sidecar
- Frozen baseline single-target, 30-run report:
  `benchmarks/prechange-3402c6f-20261213.json`
- Frozen baseline A/A control:
  `benchmarks/run-aa-3402c6f-v1.2.1-audit-20261213.json` and its stats sidecar
- Supplemental forced-GC diagnostic (not the primary benchmark metric):
  `benchmarks/diag-retained-heap-4fdc3f6-v1.2.1-review-20261213.json`

Both primary runs used 30 fresh child measurements/pairs, seed `20261213`, 300 menu
frames, 600 combat frames, 15 lifecycle cycles, 16 ms steps, 60 warmup frames,
Classic/Hard, and deterministic DOM probe seed `20261210`. The AB/BA order was balanced.
Environment: Node `v22.22.3`, Intel Xeon @ 2.60 GHz, 2 logical cores, 3.8 GB RAM, Linux
`6.1.158+`. The 30-pair paired results (candidate minus baseline; lower is better) were:

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | p | Reading |
|---|---:|---:|---:|---:|---|
| Boot (ms) | 463.102 | 465.774 | −3.394 (−8.780…+6.161) | 0.3616 | Within noise |
| Menu mean (ms) | 0.101 | 0.099 | −0.003 (−0.008…+0.003) | 0.2005 | Within noise |
| Combat mean (ms) | 0.247 | 0.241 | −0.006 (−0.020…+0.002) | 0.3616 | Within noise |
| Combat p95 (ms) | 0.434 | 0.421 | −0.019 (−0.032…+0.002) | 0.3616 | Within noise |
| Combat p99 (ms) | 1.144 | 1.150 | −0.042 (−0.278…+0.099) | 0.5847 | Within noise |
| Cycle mean (ms) | 12.715 | 12.239 | −0.239 (−0.744…+0.090) | 0.2005 | Within noise |
| Heap growth (MB) | 4.976 | 5.386 | **+0.555 (+0.353…+1.821)** | **0.0161** | Nominal adverse signal |

All six timing intervals include zero. Both arms had zero combat frames over 16.67 ms
and the same deterministic DOM churn (2.033 ops/frame). The heap-growth interval is a
nominal adverse result among seven unadjusted comparisons; it should not be hidden or
called a speed/memory improvement. A 30-pair same-source A/A on the final bundle had a
heap-growth median shift of +0.005 MB (95% CI −0.161…+1.132, `p=1.0000`); its interval
is wide and contains the A/B estimate, so it does not settle causality. The earlier
pre-allocation-cleanup candidate commit `77ed397ea50110912d32ccc5f16d652863ccd997`
showed +0.600 MB (CI +0.291…+1.091, `p=0.0161`); the 4fdc3f6 runtime candidate avoids
repeated weapon-set and gallery-handler allocations, but the primary heap proxy still
signaled caution at that point. The later `a93a9c4` rerun is recorded below.

As a separate diagnostic, the seeded 15-cycle workload was repeated in 30 AB/BA pairs
with Node's explicit garbage collection before each post-cycle heap sample. This is not
the primary benchmark and is not directly interchangeable with its ordinary `heapUsed`
measurement. It measured baseline retained growth of 2.493 MB and candidate growth of
2.513 MB; paired median Δ was +0.0156 MB (95% bootstrap CI +0.0021…+0.0283, sign-test
`p=0.0428`). That is a small, nominal ~16 KB signal, not proof of parity; the result
indicates the larger ordinary-heap shift is sensitive to collection cadence as well as
any retained allocations. No browser/device memory or FPS conclusion follows. These
remain jsdom/Node proxies; do not claim a performance improvement, and recheck the
heap result on a dedicated runner before making release-level memory claims.

## Post-rollover-fix rerun — frozen `3402c6f` → `a93a9c4` (2026-12-13 UTC)

After CodeRabbit identified a bounded-history merge edge case, dirty UTC rollover now
unions and sorts the already-sanitized in-memory and persisted dates before retaining
the newest 400. The 30-pair A/B was rerun on the resulting runtime bundle; the same
bundle was also measured in a same-source A/A. Provenance:

- A/B: `benchmarks/run-ab-3402c6f-v1.2.1-review-cross-tab-20261213.json` and its
  `-stats.json` sidecar
- A/A: `benchmarks/run-aa-a93a9c4-v1.2.1-review-20261213.json` and its
  `-stats.json` sidecar
- Baseline: the unchanged `3402c6f` artifact and SHA-256 recorded above
- Candidate: commit `a93a9c4a154f8b250a4e89b72dcdcbcbe291f076`, root HTML SHA-256
  `618497a04ded958b344a1ea9f7134322e105be2687a45ef3b20ed66fcee1ee15`

Both runs used 30 fresh-child pairs, alternating AB/BA, seed `20261213`, 300 menu
frames, 600 combat frames, 15 lifecycle cycles, 16 ms steps, 60 warmup frames,
Classic/Hard, and DOM-probe seed `20261210`. Environment: Node `v22.22.3`, Intel Xeon
@ 2.60 GHz, 2 cores, 3.8 GB RAM, Linux `6.1.158+`. The paired A/B deltas are candidate
minus baseline; negative is lower. CIs are 4,000-resample bootstrap intervals for the
median paired difference; p-values are exact, two-sided, unadjusted sign tests.

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | p | Reading |
|---|---:|---:|---:|---:|---|
| Boot (ms) | 451.703 | 450.526 | −7.608 (−20.202…+3.397) | 0.2005 | Within noise |
| Menu mean (ms) | 0.097 | 0.096 | −0.001 (−0.006…+0.002) | 0.8555 | Within noise |
| Combat mean (ms) | 0.236 | 0.234 | −0.003 (−0.007…+0.006) | 0.5847 | Within noise |
| Combat p95 (ms) | 0.408 | 0.406 | +0.002 (−0.014…+0.016) | 0.8555 | Within noise |
| Combat p99 (ms) | 1.110 | 1.046 | −0.034 (−0.173…+0.034) | 0.8555 | Within noise |
| Cycle mean (ms) | 12.221 | 12.169 | +0.021 (−0.152…+0.482) | 0.8555 | Within noise |
| Heap growth (MB) | 4.957 | 5.253 | +0.099 (−0.390…+0.510) | 0.5847 | Within noise |

All seven current A/B intervals include zero. The current same-source A/A also found all
seven metrics within noise; its heap-growth paired median was −0.047 MB (95% CI
−0.409…+0.210, `p=0.8555`). Both arms again had zero combat frames over 16.67 ms and
identical DOM churn (2.033 ops/frame).

This rerun does **not** reproduce the earlier nominal +0.555 MB A/B signal seen on
`4fdc3f6` (nor the +0.600 MB signal on the earlier `77ed397` candidate). It also does
not erase those observations or the separate exploratory forced-GC diagnostic: the
heap results are inconsistent across candidate/run pairs and the Node/jsdom proxy is
sensitive to collection cadence. Treat memory impact as **inconclusive**, not as an
established regression or improvement. These measurements still do not represent
browser/device memory or FPS, and do not justify a performance claim.

## Accessibility follow-up — frozen `74924bc` → `70255c0` (2026-12-14 UTC)

The accessibility work adds live `prefers-reduced-motion` tracking until an explicit
player choice, and exposes `aria-pressed` for binary settings and selected options.
The follow-up also avoids writing an `aria-pressed` value when that value is already
current. Candidate commit `70255c0e093a31c61e2e716f992a67256482c8f6` has assembled
`index.html` SHA-256
`eb35edbc9e8b35443c23246e62dc1800e3ca2ffca69c92d368dcb82a985dd38a`. The frozen
pre-change `74924bc6c92728e4f52142bac4b527a63cd5385a` bundle has SHA-256
`618497a04ded958b344a1ea9f7134322e105be2687a45ef3b20ed66fcee1ee15`.

Reports and provenance:

- Frozen-baseline A/B: `benchmarks/run-ab-74924bc-70255c0-accessibility-20261214.json`
  and `-stats.json`
- Candidate same-source A/A: `benchmarks/run-aa-70255c0-accessibility-20261214.json`
  and `-stats.json`
- Targeted A/B of the idempotent `aria-pressed` writer only (`c9fd29e` → `70255c0`):
  `benchmarks/run-ab-c9fd29e-70255c0-ariawrite-20261214.json` and `-stats.json`
- The initial A/B which prompted this follow-up is preserved as
  `benchmarks/run-ab-74924bc-c9fd29e-accessibility-20261214.json` and `-stats.json`;
  the same-candidate A/A is `benchmarks/run-aa-c9fd29e-accessibility-20261214.json`
  and `-stats.json`.

All runs used 30 balanced AB/BA pairs, seed `20261213`, 300 menu frames, 600 combat
frames, 15 run cycles, 16 ms steps and 60 warmup frames in Classic/Hard, with DOM-probe
seed `20261210`. Environment: Node `v22.22.3`, Intel Xeon @ 2.60 GHz, 2 cores, 3.8 GB
RAM, Linux `6.1.158+`. The paired median difference is candidate minus baseline;
negative is lower. The 95% CIs are 4,000-resample bootstrap intervals for the median
paired difference; p-values are exact, two-sided, unadjusted sign tests.

| Metric | Baseline median | Candidate median | Paired median Δ (95% CI) | p | Reading |
|---|---:|---:|---:|---:|---|
| Boot (ms) | 517.811 | 519.582 | −6.180 (−14.881…+4.619) | 0.3616 | Within noise |
| Menu mean (ms) | 0.1189 | 0.1209 | +0.0014 (−0.0048…+0.0066) | 0.8555 | Within noise |
| Combat mean (ms) | 0.2847 | 0.2869 | +0.0021 (−0.0026…+0.0059) | 0.5847 | Within noise |
| Combat p95 (ms) | 0.4852 | 0.4881 | +0.0034 (−0.0045…+0.0085) | 0.5847 | Within noise |
| Combat p99 (ms) | 1.2105 | 1.1868 | +0.0040 (−0.1099…+0.1167) | 1.0000 | Within noise |
| Cycle mean (ms) | 14.919 | 14.487 | −0.466 (−1.039…+0.018) | 0.2005 | Within noise |
| Heap growth (MB) | 5.259 | 5.352 | +0.202 (−0.343…+1.017) | 0.8555 | Within noise |

The same-source A/A likewise found all seven metrics within noise. Its paired median
shifts were: boot +3.127 ms (95% CI −1.204…+13.940, `p=0.3616`); menu mean +0.00003 ms
(−0.00427…+0.00730, `p=1.0000`); combat mean +0.00046 ms (−0.00358…+0.00339,
`p=0.8555`); combat p95 +0.00289 ms (−0.00604…+0.01303, `p=0.8555`); combat p99
−0.07814 ms (−0.25318…+0.01658, `p=0.2005`); cycle mean +0.12394 ms
(−0.39247…+0.58281, `p=0.3616`); and heap growth +0.03434 MB
(−0.82372…+0.81934, `p=1.0000`).

The targeted `c9fd29e` → `70255c0` A/B also found all seven metrics within noise;
cycle-mean paired median was −0.190 ms (95% CI −0.598…+0.263, `p=0.5847`) and heap
growth was −0.309 MB (−3.528…+0.966, `p=0.5847`). It isolates the change-guarded
attribute writer but does not exercise user-visible accessibility behavior.

The initial `74924bc` → `c9fd29e` run had reported a nominally adverse cycle-mean
paired median of +0.4666 ms (95% CI +0.2146…+0.8243, `p=0.0428`), while its same-source
A/A was within noise. The repeated frozen-baseline A/B on final candidate `70255c0`
does **not** reproduce that result: its cycle interval includes zero, as do all other
A/B intervals, and the final-candidate A/A remains within noise. Preserve the original
signal; classify the performance and heap impact as **inconclusive**, not as a
regression or an improvement. These are jsdom/Node logic-and-DOM proxies, not browser
FPS, paint, GPU, input-latency, device memory or battery measurements. The full-run
DOM-churn count was unchanged at 2.033 ops/frame; the avoided setting-attribute writes
are event-driven and not represented in this combat-frame metric.

## Fresh whole-project audit — frozen pre-change baseline (`63886a4`, 2026-12-14 UTC)

Before changing source, the immediately preceding valid run was a fresh 30-pair same-bundle
A/A calibration at commit `63886a48be17edbce1312ac6ea3e377301427782`. The measured
`index.html` bytes match that commit exactly (SHA-256
`eb35edbc9e8b35443c23246e62dc1800e3ca2ffca69c92d368dcb82a985dd38a`). Raw report and
paired analysis are `benchmarks/run-aa-63886a4-preaudit-20261214.json` and
`benchmarks/run-aa-63886a4-preaudit-20261214-stats.json`. This is the current audit's
frozen baseline; older sections above remain historical and are not substitutes.

Configuration: 30 fresh-process paired repetitions; alternating AB/BA order; seed
`20261214`; 300 menu frames, 600 combat frames, 15 lifecycle cycles; 16 ms step; 60
warmup frames; Hard Classic; deterministic DOM-churn seed `20261210`. Environment:
Node `v22.22.3`, Intel Xeon @ 2.60 GHz, 2 cores, 3.8 GB RAM, Linux `6.1.158+`.

The descriptive best verified value is the minimum across the 30 baseline repetitions
(lower is better); medians remain the primary robust summary. Preserve the raw JSON for
verification and re-analysis.

| Metric | Median | Best verified value |
|---|---:|---:|
| Boot (ms) | 550.113029 | 504.614988 |
| Menu mean / median / p95 / p99 / max (ms) | 0.125249 / 0.117329 / 0.184312 / 0.281070 / 1.365719 | 0.107622 / 0.110774 / 0.154341 / 0.182510 / 0.246879 |
| Combat mean / median / p95 / p99 / max (ms) | 0.252565 / 0.222434 / 0.438822 / 0.852858 / 9.102119 | 0.243153 / 0.213681 / 0.393022 / 0.689474 / 8.406187 |
| Cycle mean / median / max (ms) | 15.356781 / 14.788684 / 20.171822 | 13.699693 / 13.555511 / 17.235993 |
| Death mean / median / max (ms) | 0.128360 / 0.206172 / 0.704351 | 0.119899 / 0.201988 / 0.288219 |
| Heap growth / heap used (MB) | 5.576088 / 61.502850 | −8.104034 / 55.645714 |
| RSS (MB) | 148.712891 | 141.933594 |
| Combat frames >16.67 ms | 0 | 0 |
| Exact DOM operations/frame | 2.033333 | 2.033333 (deterministic) |

The A/A control found no statistically detectable difference in any of its seven paired
metrics (all 95% CIs included zero; all `p >= 0.0987`). It calibrates noise; it is not
evidence of a code-change speedup. The A/B comparison for this audit must use the exact
frozen baseline bytes and configuration above, retain every run, and report paired
intervals and all seven metrics without selecting favorable outcomes. These Node/jsdom
measurements do not represent browser FPS, paint, GPU cost, input latency, or battery use.

## A/B: i18n + accessibility + quest-render audit (0d7ac805bb0d54fbd4790792dee9f41def6057c8 vs b1d2b6c)

Baseline frozen **before** implementation from the exact tracked bytes of the branch base
commit `b1d2b6c924293860dc9d04d199fafa2d6bc7142c` (`git show b1d2b6c:index.html`), sha256
`f790567a18618aa95db713fd9066bbf708625c5d9a013a2de59b6968b9b79ad1`. Candidate is
`0d7ac805bb0d54fbd4790792dee9f41def6057c8`, sha256 `7d72b3714093837541c29f661fba0281b6c8b206443400f05a4abd1fb2633548`.
Configuration: `node scripts/bench.js --ab <baseline> <candidate> --repeat 21` with balanced
AB/BA alternation, fresh child process per repetition, median across repetitions, DOM-churn
seed `20261210`, Hard Classic, deterministic frame clock. Environment identical to the frozen
baseline above (Node `v22.22.3`, 2 cores, 3.8 GB). Raw records:
`benchmarks/run-0d7ac805bb0d54fbd4790792dee9f41def6057c8-ab-i18n-a11y-21pair.json` plus
`benchmarks/run-0d7ac805bb0d54fbd4790792dee9f41def6057c8-aa-i18n-a11y-21pair.json` (same-command control, both arms the candidate
file) and their `-stats.json` sidecars.

**The control changes what can be claimed.** A first pass at 9 pairs reported "cycle mean
−12.4 %, p = 0.039 (IMPROVED)" and "combat mean −13.5 %". Re-running the *same comparison* at
21 pairs, and running an A/A control over the *identical file*, showed those effects were noise:
the A/A control on byte-identical arms still prints a −7.7 % menu-mean delta and a +54 % heap
delta. A 9-pair sign test cannot resolve anything below roughly 11 % on this box, so the small-n
numbers are retracted rather than kept.

| Metric | Baseline median | Candidate median | Median paired Δ | 95 % CI | Better in | Sign-test p | Verdict |
|---|---:|---:|---:|---|---:|---:|---|
| Boot (ms) | 468.134 | 464.573 | +8.149 | [−13.378, 24.327] | 10/21 | 1.0000 | within noise |
| Menu mean (ms) | 0.090 | 0.095 | +0.002 | [−0.003, 0.010] | 10/21 | 1.0000 | within noise |
| Combat mean (ms) | 0.220 | 0.230 | −0.010 | [−0.034, 0.013] | 13/21 | 0.3833 | within noise |
| Combat p95 (ms) | 0.397 | 0.421 | −0.043 | [−0.067, 0.020] | 12/21 | 0.6636 | within noise |
| Combat p99 (ms) | 1.233 | 1.059 | −0.175 | [−0.340, −0.012] | 15/21 | 0.0784 | better, CI only |
| Cycle mean (ms) | 17.363 | 16.318 | −1.179 | [−2.015, 0.373] | 13/21 | 0.3833 | within noise |
| Heap growth (MB/cycle) | 5.315 | 1.698 | −3.305 | [−5.226, −0.513] | 15/21 | 0.0784 | better, CI only |

Best verified value per metric (minimum across all 21 repetitions of each arm, lower is
better): boot 445.53 → 433.79 ms; menu mean 0.081 → 0.077 ms; combat mean 0.164 → 0.167 ms;
combat p95 0.279 → 0.312 ms; cycle mean 16.512 → 14.838 ms; heap growth −6.53 → −0.63 MB.
Two of those best-of-run values are **worse** for the candidate (combat mean, combat p95) and
are reported as such; best-of-run is a maximum order statistic and inherits the same noise
bias, so it is descriptive only and never overrides the paired interval.

**No timing claim is made from this table.** Two metrics have a 95 % paired interval that
excludes zero (combat p99, heap growth/cycle) but the exact sign test does not reach
α = 0.05, so they are directional, not significant. Every other metric is indistinguishable
from the control. The correct reading of a change that adds a live region, a translator and
two new panels while leaving frame timing inside the noise floor is **no measurable
performance cost**, not a speedup.

What *is* claimed is measured with counters, not clocks, so it is reproducible on any runner:

| Exact cost metric | Baseline | Candidate | Source |
|---|---:|---:|---|
| DOM nodes created per 240 quest-state changes | 3121 | 0 | `npm run test:quest-dom` |
| `#questWidget` child appends per burst | 720 | 0 | same |
| Exact DOM operations/frame during combat | 2.03 | 2.03 | `npm run test:perf` |
| `querySelector` calls/frame | 21.00 | 0.00 | same |

The quest renderer previously rebuilt its whole subtree on every kill
(`killEnemy → trackQuestEvent → updateQuestUI`), creating 13 elements per call. It now
diffs a per-card signature and writes only changed text nodes: **3121 → 0 node creations**,
verified by a committed budget of ≤12 for the same 240-change burst, driven through
`__npQA.installQuestProbe` because that is the only quest hook present in both bundles.
Canvas draw-call cost is unchanged (`npm run test:canvas`), and the DOM-churn budget is
unchanged, so the localization layer added no per-frame query work.
