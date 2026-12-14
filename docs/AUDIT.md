# Audit: PR #7 state (`e3d238a`) — findings, fixes, evidence, blockers

Scope: the code and tooling on `main` at `e3d238a` (PR #7, the `src/` split), plus
its CI/CD. Every finding below has a reproduction or a measurement; anything that
could not be verified is listed under **Blockers** instead of being claimed.

## 1. Plan (executed in this order)

1. Freeze the baseline at `e3d238a` (index.html SHA-256 `4721b65b…`) before changing code.
2. Audit the code and CI with static analysis, CI logs/annotations and runtime probes.
3. Fix verified defects; add a regression guard for each one and prove the guard fails on the buggy source (mutation test).
4. Make the benchmark harness reproducible (interleaved A/B, median + best, provenance).
5. Re-run the A/B on the final candidate; run the full local CI chain.
6. Sync docs, open a PR, request a CodeRabbit review, address findings, merge when green.

## 2. Findings

| # | Area | Finding | Evidence | Status |
|---|------|---------|----------|--------|
| 1 | Runtime (i18n) | `LANG.vi` declared **twice** in `src/03`; the second block silently shadowed the first, so `SCORE`, `KILLS`, `GOLD_EARNED` showed in English in the Vietnamese session summary. | AST scan: `vi` tables 65 + 64 keys; 3 keys only in the shadowed block. | **Fixed.** Merged into one table; resolved values for all other keys unchanged (compared before/after). Guards: `no object literal in src/ shadows a key`, `en/vi key parity`, `summary labels translated`. |
| 2 | Runtime (i18n) | Shop shows English `MAXED` and `tap/click to upgrade` in Vietnamese; cost label used a raw `GOLD`. | Static scan of every literal `L()`/`TT()` key against its table: 2 misses. | **Fixed** (strings added to `VI_TEXT`, cost label through `TT`). Guard: `every literal L()/TT() string resolves in its own table`. |
| 3 | CI/CD | **Historical state:** GitHub Pages was not enabled; `gh api repos/coderunknow/Neon-purge/pages` returned 404 and a `main` deploy run failed at the deploy step. | API 404; run 48291153811. | **Resolved later:** current `pages.yml` treats the disabled state as a notice plus skipped deployment; see finding 17. |
| 4 | CI/CD | **WebKit E2E failed** on the PR #7 CI run (job 148256035251): `HUD panels open once per tap` (Tab→`#statPanel` never got `show`) and `saves a run … CONTINUE` (no return to `playing`). The same commit's `main` push run passed WebKit. | Check-run annotations (job logs are on a blob host the sandbox cannot reach). | **Not root-caused.** Browsers cannot run in this sandbox (CDN blocked). Mitigation: failures now report state, panel/pause classes, input-ready and ad-lock flags. See hazards below. |
| 5 | Game logic (hazard) | Panel openers and B/K/Tab are **silently refused** in `levelup` and `dead` (`__npCanOpenGameplayPanel`). An unattended Hard Classic run reached `dead` after **10.3 s** of game time (jsdom probe, no input). The E2E tests idle in a live run between steps. | jsdom probe (script not committed); source of `__npCanOpenGameplayPanel`. | **Documented; not changed.** Changing gameplay gating is a product decision. The E2E tests now expose the state when this happens. |
| 6 | CI/CD | `playwright.config.js` uses `retries: 2` in CI. A test that passes on retry is green. The CI reporter (`--reporter=line,github`) prints it as flaky in the job log, but its trace is kept only for the first retry and artifacts upload only on `failure()`, so a passing retry leaves no uploaded trace. | `ci.yml` reporter and upload conditions; `playwright.config.js` `trace: 'on-first-retry'`. | **Open.** Kept (it is the only current mitigation for #4). Recommend uploading retry traces or tracking flaky tests. |
| 7 | Benchmarks | `benchmarks/baseline.json` had **no commit or config**; `BENCHMARK.md` cited commits (`10e5803`, `4c05b9a`, `0498d22`) that are not in this branch's history. | `git cat-file` for those SHAs: absent. | **Fixed.** Baseline re-frozen with provenance; `BENCHMARK.md` rewritten. |
| 8 | Benchmarks | A/B ran all baseline reps, then all candidate reps, so machine drift landed on one side only. Best-of-run was not reported. | `scripts/bench.js` before this change. | **Fixed.** Interleaved A,B,A,B…; median and best-of-run both reported; JSON records commit, config, environment and SHA-256. |
| 9 | Dead code | ~20 top-level declarations are never referenced (e.g. `drawRain`, `queueRunSave`, `UPGRADE_RARITY_COLORS`, `BOSS_ULTS`, `MUSIC_REMOTE_URLS`, `readUserTextScale`). | ESLint `no-unused-vars` on the assembled script. | **Open (low value).** Left in place: the source is one-line minified style and removal carries risk for a few KB. |
| 10 | Tooling | ESLint on the assembled script reports many `no-undef` false positives (`window.X = function…`, `Object.defineProperty(globalThis, …)`). | Manual inspection of each hit. | **Not a bug.** Not added to CI. |

### Verified NOT bugs (checked, no change)

- **Glow sprite cache thrash.** `getGlow` rounds sizes and caps at 256 entries. Measured canvas allocations during a Hard Classic combat run: **0.04 per frame** over 600 frames (24 total). No thrash on this path.
- **Per-frame DOM churn.** Exact jsdom counters: 4.03 DOM ops/frame (classList 1.0, style/text writes 3.03, others 0). Already within the budget set by PR #5.
- **Profile (jsdom, 1500 combat frames).** No dominant hotspot: GC 10.2 %, `render` 5.0 %, `glow` 2.6 %, `update` ~3.5 % combined, jsdom internals the rest. Browser canvas and paint cost cannot be measured in this sandbox.

| 11 | Benchmarks | A child-process A/B reported boot −3.4 % and −6.4 %. An in-process interleaved check gave +1.2 % and −5.6 %. | `scripts/bench-boot.js`, `benchmarks/boot-ab-inprocess.json`. | **Not a finding.** Treated as noise; no boot claim is made. |
| 12 | Benchmarks | `bench-gate.js --update` could record `HEAD` as the commit while measuring uncommitted `index.html`. | Code review of `sourceCommit()` (CodeRabbit). | **Fixed.** `--update` refuses when the working-tree `index.html` differs from `HEAD`, and records `indexHtmlSha256`. |
| 13 | Benchmarks | The gate measured 10 cycles but compared against a baseline frozen at 15, so the cycle-mean budget compared different runs. | `GATE_CONFIG` vs `benchmarks/baseline.json` config. | **Fixed.** One `GATE_CONFIG` (15 cycles) drives the child run and the record. `bench:check` re-run: OK. |
| 14 | Benchmarks | `bench-gate.js` **enforces** the PR4 comparison: it fails when a DOM-counter reduction misses its threshold, or when combat mean exceeds 1.5× the PR4 value. The PR4 record was measured at commit `3f240fc` with an older harness (3 processes, not interleaved), so those comparisons are cross-commit and not an A/B of this branch. | `benchmarks/pr4-baseline.json`; `scripts/bench-gate.js` `failures++` on those checks. | **Enforced; gate passes.** The timing checks against PR4 carry that harness caveat. Not used as evidence for a speed claim. |
| 15 | E2E | Touch-path panel waits used raw `expect`/`waitForFunction` with no bound and no diagnostic. | Review (CodeRabbit). | **Fixed.** Bounded 10 s waits with diagnostics for desktop and touch. Runs in CI only (CDN blocked here). |
| 16 | Tooling | `scripts/lint.js` doc-count pattern missed the qualified form "77 unit checks", so a stale CHANGELOG count passed lint. | Mutation: `77 unit checks` in `[Unreleased]` → lint CLEAN before the fix. | **Fixed.** Pattern accepts `unit`/`smoke` qualifiers. Mutation now fails with `documents "77 checks"`. |
| 17 | CI/CD | **Owner decision: Pages stays off.** At this point in the audit, `pages.yml` still failed on each green `main` CI run. | Owner answer (PR #8 thread). | **Resolved later in this audit:** the disabled case now emits a notice and skips the deploy job, keeping the workflow green; production remains on Vercel. |
| 18 | Tooling | ESLint `no-func-assign` on the assembled script: 6 hits in this run (`resetInput`, `renderBG`, `fireGun`, `killEnemy`, `die`, `update`). An earlier note said 7. | Inspected each site in the assembled file. Each one is a wrapper patch: `resetInput = wrappedResetInput`, `die = function(){ __npOriginalDie.apply(...) }`, and similar. Function declarations are mutable bindings, so this is valid and intentional. | **Not a bug.** Lint suppression left out on purpose; the pattern is the game's patch layer. |
| 19 | CI/CD | WebKit E2E `HUD panels open once per tap` failed on `dedf5cd` (run 48324509023, check 148376202736) with "Test timeout of 30000ms exceeded" and `diagnose()` = "(page evaluate failed)". The CI command overrode the 60 s config ceiling with `--timeout=30000`, added in e3d238a. `startClassicRun()` can itself wait up to 30 s for input readiness, so on a slow WebKit run the test deadline expired before the bounded 10 s waits could report. | Check-run annotations; `git log -S--timeout=30000 -- .github/workflows/ci.yml` → e3d238a. | **Fixed (CI command).** Removed the override; the config's 60 s ceiling applies. Root cause of the lost diagnostics. Underlying WebKit slowness is not fixed, and the same test passed on the two preceding commits. |
| 20 | CI/CD | Push-triggered CI run 48326233327 failed the Chromium job in `Install Playwright browsers` after 2 s; the PR run for the same commit passed the same step in 46 s. Test steps did not run. | Job step timings via `gh api actions/runs/<id>/jobs` (log archive unreachable from the sandbox). | **Fixed.** Install retried up to 3 times (`ci.yml`); test steps are not retried by this change. Root cause of the download failure not known. |

## 3. Changes in this PR

- `src/03-storage-i18n-graphics.js`: merged duplicate `vi` table; added `SCORE`, `KILLS`, `GOLD_EARNED`; added `VI_TEXT` entries `MAXED`, `tap/click to upgrade`.
- `src/06-economy-shop-pools.js`: cost label through `TT('GOLD')`.
- `test/neon-purge.js`: 4 static guards (duplicate keys, en/vi parity, shadowed labels, L()/TT() resolution). Suite: 77 → 81.
- `tests/e2e/neon-purge.spec.js`: `diagnose()`, `waitForPlaying()`, `pressAndExpectPanel()` report state on failure.
- `.github/workflows/pages.yml`: Pages-enabled preflight. `scripts/lint.js` guards it.
- `scripts/bench.js`: interleaved A/B, best-of-run, provenance in JSON, `--commit`.
- `scripts/bench-gate.js`: `--update` records commit and config.
- `scripts/bench-boot.js`: interleaved in-process boot micro-benchmark (new).
- `benchmarks/baseline.json`: re-frozen with provenance. Records: `benchmarks/ab-e3d238a-vs-candidate.json` (final A/B), `benchmarks/aa-control-e3d238a.json` (A/A noise floor), `benchmarks/boot-ab-inprocess.json`.
- Docs: README, ROADMAP, CONTRIBUTING, docs/TESTING.md (88 checks), CHANGELOG `[Unreleased]`, BENCHMARK.md, this file. `AUDIT_PLAN.md` (scratch) removed.

## 3b. Second pass — render hot path (this turn)

Six draw-call changes (documented in `CHANGELOG.md`), measured against the frozen
`43246bf9…` bundle: combat 1186.79 → 817.41 ops/frame (-31.1 %), menu 505.77 →
338.48 (-33.1 %), identical DOM churn (4.03/frame) and identical entity census
under the pinned PRNG stream. Evidence and the adverse buckets are in
`BENCHMARK.md`; the regression tests are 66–68c and they fail on `43246bf`.

Things this pass proved wrong or unmeasurable, kept on record so they are not
repeated:

- `pretendToBeVisual: false` in the jsdom harness is a **dead end**: the bundle
  never queues its first frame, and three rAF-driven suites die with "no rAF
  callback queued" (measured, reverted).
- The menu `path` bucket increase is **real, not a rounding artefact** — batched
  `rect()` calls replace per-star `fillRect`. It is the cheaper class but this
  proxy cannot price raster, so the claim is limited to op counts.
- jsdom wall-clock deltas below ±12 % are noise on this box
  (`benchmarks/aa-control-e3d238a.json`); boot +4.4 %/−2.6 % and combat p99
  +4.8 % are inside it and are reported as inconclusive.
- GitHub Pages being disabled made `pages.yml` red on every green `main`. Fixed by
  turning "disabled" into a skipped deploy job; `scripts/lint.js` now fails if a
  future edit turns that skip back into a failure.

## 3c. Third pass — object pools, then a review of this PR (this turn)

Two things happened here, and the second one changed how the first is evidenced.

**Pool integrity.** `freeBullet`/`freeParticle`/`freeOrb` had no idempotence guard, so a
double release enqueued the same object twice and two live entities then shared x/y/dmg/
pierce/trail; `freeOrb` was the only unbounded pool; and two whole-list resets dropped
bullets plus their trail records without returning them. Fixed with `__pooled` guards, an
`ORB_POOL_LIMIT`, and `releaseBullets()`/`releaseParticles()` wired into both resets.
Evidence is allocation counters and integrity checks (69), not wall clock: a clean seeded
7-rep A/B (`benchmarks/ab-0ad2406-pool.json`) moved combat frame time by less than the
±12 % A/A noise floor in either direction, so no timing claim is made.

**Review follow-ups.** CodeRabbit's six findings on PR #9 — five real, one already fixed on
the branch. Two were in the *measurement plumbing* rather than the game, which is the more
dangerous class because nothing fails: `combat.state` was overwritten by a string so the
state draw-call budget never ran, and a missing `--seed` installed seed 1 while reporting
`seed: null`. The other three were shipped-code invalidation gaps: the minimap bake could
survive an arena rebuild under a restored `runId`, a mid-frame zoom reset could leave the
shared transform cache stale, and a DPR change cleared the cached menu background without
invalidating it. Each has a check (71–75) and each check was seen to fail with its own fix
removed. Details in `CHANGELOG.md`.

## 3d. Current pass — saved-run safety, accessibility default, and E2E matrix (2026-12-10)

Baseline for this pass is the exact pre-change branch tip `5fe4511c34f1d845b790c37e71d28b79c08b54b7`, with `index.html` SHA-256 `913059a9d9e1cb16bdca1e2e65a35e257f017101b0c6640f71f4a4331d7b1889`. The seeded 15-pair A/A and A/B results and limitations are in `BENCHMARK.md` and the corresponding JSON records.

| Area | Verified finding | Change / evidence |
|---|---|---|
| Saved-run security | `restoreRunSnapshot()` accepted saved quest fields, and `updateQuestUI()` concatenated `q.title` into `innerHTML`. A crafted saved title created an `<img>` node in `#questWidget` in the jsdom probe; event-handler execution was not established. | Restore now reconstructs quests from `QUEST_POOL`, canonicalizes title/type/target, caps progress/rewards/counters/list size, drops unknown IDs/materials, and the UI uses text nodes. The hostile-save test covers markup, out-of-range numbers, invalid IDs/counters, and bounds; it fails against the frozen pre-change bundle. |
| Accessibility | JavaScript reduced-motion setting defaulted to false despite CSS honoring the OS preference; unrelated setting saves could also persist the OS-derived value as if the player had chosen it. | `prefers-reduced-motion` seeds the default only when storage has no explicit boolean. Unrelated saves keep it implicit; only the motion toggle stores a user choice. Regression coverage checks boot precedence, unrelated-save/reload with a changed OS preference, and explicit ON/OFF toggle persistence against the opposite OS preference. |
| E2E matrix | `devices['iPad Air']` was undefined in the installed Playwright version, so the tablet project had no device preset and fell back to default desktop configuration. | Switched to the available `iPad (gen 11)` preset. Unit coverage checks the six project names, actual device-engine metadata, CI matrix coverage, and matching per-job install command. The six-job matrix now configures 6 engine installs instead of 18. |
| Runtime performance | 15-pair seeded A/B against the frozen parent found the run-start cycle proxy improved (median −10.1%; paired median −2.356 ms, 95% CI [−3.190, −1.936], sign-test p=0.001). Other menu/combat timings were inconclusive; the apparent heap reduction also occurs in the identical-source A/A control and is discarded as order/GC noise. | See complete medians, bests, A/A noise control, and adverse values in `BENCHMARK.md`; this is jsdom timing, not browser FPS. |
| Measurement reproducibility | The DOM-churn probe was documented as deterministic but its window used the platform PRNG. Identical source produced 4.03 ops/frame once and 4.46 on a later gate run, making a supposedly exact counter fail its 5% budget. | DOM and canvas probes now seed the PRNG (`20261210`) by default; `test:perf` repeats and compares exact counts, the benchmark gate checks repeatability, and the seed is recorded in benchmark metadata. The frozen pre-change source also measured exactly 4.03 ops/frame twice, confirming the baseline value. |

At the end of the initial 3d pass, `npm run ci` passed and `npm run audit` found 0 vulnerabilities; its Playwright matrix had not yet been run locally because browser executables were missing. The subsequent continuation below records the refreshed local Chromium check and full-suite results. The broad audit remains limited to verified defects and evidence-backed improvements rather than an unspecified product feature or desktop performance target.

## 3e. Continuation — accessibility persistence, benchmark precision, lifecycle policy (2026-12-10)

Before any new browser timing run, froze the immediately preceding valid replay in
`BENCHMARK.md`: pre-edit branch tip `4e8a6e0133a9a4c0d7e5cdcca2d4ee4e8d2a1413`, exact
`index.html` SHA-256 `154bd20eba7ea83718865f45cef941d31d3756ff80e913344a673679c4ac69ff`,
full fixed/live configuration, environment, and median plus best observed values. The
stored `207ba36` reports used a byte-identical HTML input; the older `53eb6e1` comparator
is not the new baseline.

| Area | Verified finding | Change / evidence |
|---|---|---|
| Accessibility persistence | An OS-derived reduced-motion value was being saved during unrelated settings changes, making it stale if the OS preference changed before the next load. | Keep the default implicit unless the player uses the motion toggle; regression covers unrelated-save/reload and explicit ON/OFF. The regression fails against the frozen pre-fix bundle; current local suite passes. |
| Benchmark timestamp precision | The prior fixed-step probe preserved only 6,000/12,000 renders at origins `1e10`, `1e12` and `1e15` because its `1e-7 ms` guard was lost to timestamp quantization. | Per-frame guard includes `Number.EPSILON * max(1, abs(timestamp))`; reject origins that would require >17 ms. Regression preserves 12,000/12,000 through `1e15` and tests the rejection boundary. This is benchmark-clock hardening, not a game-speed claim. |
| Embedded lifecycle | Existing Chromium reports recorded `Permissions policy violation: unload is not allowed in this document`; SDK cleanup was registered on both `pagehide` and the blocked `unload` event. | Keep cleanup on `pagehide`, remove the blocked `unload` hook, and verify registration at boot. This eliminates a known host-policy console warning without dropping the lifecycle event supported in the embedded target. |

The benchmark A/A finding is also documented: the prior fixed A/A menu callback-mean
paired shift was +0.0117 ms, larger than its matching A/B shift (+0.0039 ms), so that
smaller menu delta is not attributed to code. The new 15-pair fixed/live replay finds no detectable performance change: fixed combat
mean −0.0263 ms (95% CI −0.0683…+0.0257; p=1.0000); live native-rAF p95/p99 medians
remain 33.3/33.4 ms. Adverse live marginal shifts were combat interval mean
18.115→18.171 ms, `>17 ms` share 8.696→9.030%, and callback p99 1.9→2.0 ms. The paired
`>17 ms` difference points the other way (−0.334 percentage points; 95% CI
−3.0100…+3.3445; p=0.7905); it is the median of paired deltas, not the difference of
arm medians. The fresh live A/A also has broad interval/tail variation. See
`BENCHMARK.md` for all reports, exact hashes, bootstrap intervals, and A/A analysis; no
speed claim is supported.

Local verification after the continuation changes: `npm run ci` passed (lint, browser
benchmark syntax, source sync, smoke 9/9, unit 100/100, DOM/canvas gates, benchmark gate,
production build and version); `npm run audit` found 0 vulnerabilities. Using the
restored Chromium `158.0.8127.0` executable with video/trace disabled, local Chromium E2E
passed 8/9 under the strict non-CI budget; only the existing real-browser timing test
failed (151/240 frames over 16.67 ms). Re-running with the CI-relative threshold passed
9/9 (149/240 over 16.67 ms). Treat these as shared-sandbox headless results, not desktop
performance evidence. On commit `809f3babd61d980a55592c5bd3e9b86f5a4bc18d`, both
push and pull-request CI runs passed the full six-project matrix (Chromium, Firefox,
WebKit, mobile Chrome, mobile Safari, and iPad/tablet; 9/9 each): runs `48679518328`
and `48679530547`. The refreshed CodeRabbit check is still pending. GitHub currently
reports `mergeable=true` with `mergeStateStatus=UNSTABLE`; post-merge deployment has not
run. No merge is authorized yet.

## 3f. Repository-wide audit baseline (2026-12-11 UTC)

Frozen before new implementation work at exact branch commit
`f53d55df1f62ee9a6d131ae2c27bfbfff0bf4497`. The benchmark input is the committed
`index.html` (raw SHA-256 `d28b8dc8a75698dc88bb0b32104e0186fcfccb812d099f4ff083365c89c78ba1`;
served bundle SHA-256 `b2ad1c82e53edb4bba1a86a5a533ca0a9a8f969ead8ec52abb7a9ce61324395d`).
The 15-pair fixed and live same-bundle controls, exact configuration, environment,
binary checksum and per-metric best/median observations are in `BENCHMARK.md` and
`benchmarks/chromium-{fixed,live}-aa-baseline-f53d55d.json`. Future performance A/Bs
must compare to this frozen HTML under that same workload; the earlier `4e8a6e0`→
`7e908e9` comparison is prior context, not a substitute. No runtime source was changed
before this freeze.

Baseline diagnostics: `npm ci` and `npm run audit` completed with 0 reported
vulnerabilities. The local `npm run ci` reached the unit suite but one of 100 checks
failed: `a rebuilt arena invalidates the minimap bake even under the same runId`
expected at least 3 same-count random arena rebuilds in 24 attempts and observed 2.
The test boot does not seed its `Math.random`, while wall generation uses it; this is a
sampling-dependent test threshold, not evidence that `restoreRunSnapshot()` returned
false or that the cache-key assertions failed. The failure is recorded as a test
reliability defect to fix and regress. GitHub CI had passed on `f53d55d`; the reproduced
local failure means current verification is not green until the test is hardened.

The current evidence does not identify a trustworthy large runtime win: fixed/live
A/A variation is quantified in `BENCHMARK.md`; the live baseline's combat callback mean
is 0.6453 ms and rAF p95/p99 medians are 33.3/33.4 ms in this headless SwiftShader
sandbox. Those rAF intervals are not presented-frame telemetry. Any optimization must
preserve the saved-run, quest, mobile-input, rendering, lifecycle and accessibility
regressions and show a candidate-minus-frozen-baseline result; no speed claim is
pre-authorized.

## 3g. Continuation — deterministic regression and benchmark validity (2026-12-11 UTC)

The current-head failure in 3f was a real test-reliability defect, not a minimap runtime
failure. The prior test required three random same-wall-count layouts in 24 restores but
observed only two. It now feeds each restore a distinct deterministic PRNG stream whose
wall coordinates stay outside the generator's central exclusion circle; this guarantees
all 35 obstacles are retained while producing varied geometry. Assertions still require
the same restored `runId`, equal wall count, different geometry, a changed cache key, and
one `arenaVersion` increment. The original `Math.random` is restored in `finally`.

Review of the browser benchmark found that the live callback duration was read after a
`getQuality()` snapshot. The capture now reads its end timestamp immediately after the
game-loop callback and then performs the quality check. A regression inspects the emitted
live-init script order. The scene-setup JSON also now records that probe controls are
available and that preparation/arming is planned for the measurement boundary, rather
than claiming the quest is already prepared. Existing archived reports are not rewritten:
the old live `callbackCpu` values include that same quality-snapshot work in both arms,
with no demonstrated differential bias; `BENCHMARK.md` labels this limitation and
separates the historical `53eb6e1`→`207ba36` replay from the newer comparisons.

No runtime optimization was made in this continuation. The frozen fixed/live A/A controls
show only run-to-run variation and do not establish a candidate performance gain; the
existing DOM-churn and canvas-op gates remain exact-work proxies, not presented FPS. Keep
all performance claims bounded by the corrected, same-harness evidence below.

Local verification after the test and harness edits: ten consecutive complete unit-suite
runs passed at 100/100 each; `npm run ci` passed (lint, browser-benchmark syntax, source
sync, smoke 9/9, unit 100/100, DOM-churn, canvas-op, benchmark gate, build and version),
`npm run audit` found zero vulnerabilities, and local Chromium E2E passed 9/9. The E2E
used the available temporary Chromium 158 executable with Playwright video disabled
because the sandbox lacks ffmpeg; it covers only the Chromium project locally. At this
local-only checkpoint, the six-project GitHub matrix and fresh CodeRabbit review had not
yet run on the pushed head; their later status is recorded in §3h below.

The corrected 15-pair fixed/live A/A reports are now saved under
`benchmarks/chromium-{fixed,live}-aa-baseline-f53d55d-corrected.json`. They use the same
frozen game HTML at measurement commit `928fc7a42009fe50df19c540ad15bb16b808be68`, whose
`index.html` SHA-256 matches the original `f53d55d` freeze. A malformed source-commit
argument was caught during report validation; the final `sourceCommit` fields were
reconciled to the verified checkout SHA after confirming the frozen input and current
`index.html` bytes match. Raw samples were not modified. In the corrected A/A controls,
fixed menu/combat callback-mean paired shifts are −0.0050/+0.0020 ms; live combat interval
mean is +0.0559 ms (95% CI −0.1666…+0.2227), `>33.3 ms` share −0.6689 percentage points
(CI −1.3378…0), and callback p99 +0.100 ms (CI −0.100…+0.400). All intervals include zero;
these controls establish no runtime gain. Exact best/median per-metric values and complete
configuration are in `BENCHMARK.md`.

## 3h. Post-push validation and review status (2026-12-11 UTC)

At PR head `3b911b9cbf633d4f43054cae21096bcef83acb41`, the corrected reports and audit
updates were pushed without changing runtime source. Local `npm run ci` passed all gates;
`npm run audit` found zero vulnerabilities. GitHub Actions passed on both the push run
`48722526171` and pull-request run `48722531919`: lint/smoke/unit and performance/build
checks passed, and all six Playwright projects (Chromium, Firefox, WebKit, mobile Chrome,
mobile Safari, and iPad) passed. Vercel passed and reported no unresolved preview feedback;
Supabase preview was skipped because this branch has no Supabase preview.

A fresh `@coderabbitai review` request was posted at
https://github.com/coderunknow/Neon-purge/pull/10#issuecomment-7611250797, but the resulting
CodeRabbit check was **skipped** with “manual review required for this OSS repository.”
The latest generated review therefore remains on `928fc7a`; its request to provide the
corrected controls is answered by the reports and results above. The review was not
refreshed automatically. After checks settled, PR #10 was open and GitHub reported it
mergeable with merge state `CLEAN`; no merge was performed. Keep it open pending the
manual review required by the review service and the mission criteria.

## 3i. HUD hot-path follow-up — `c87403d` → `881e538` (2026-12-11 UTC)

Before changing runtime code, froze `c87403dc89b12c497ba5ecaa4ec4c01faa09140e` and its
raw `index.html` hash in `BENCHMARK.md`; fixed and live same-source A/A controls are
`benchmarks/chromium-{fixed,live}-aa-preopt-c87403d.json`. The immediately preceding
bundle was used for the exact 15-pair A/B; candidate is `881e5384784984dcbd1b914e872cc5739c3ee874`.
Full hashes, workload, A/A noise, best values, confidence intervals and adverse signals
are in `BENCHMARK.md`; six raw JSON reports preserve every run.

The targeted audit confirmed that desktop `updateHUD()` forced each skill cooldown
layer's `.cd` `style.transform` and `.kb` `textContent` every frame, even while the skill
was ready and the displayed key was unchanged; it also rewrote Plasma Storm's color and
border on every frame. The mobile path already had value guards. Added a shared immutable
key list, cached the last desktop label/transform, and update resonance tint only on a
resonance change. The regression primes caches, tracks nested cooldown text/style and
Plasma style setters, asserts no repeated writes while stable, and verifies that entering
a cooldown and changing kill resonance still updates the UI. Small `__npQA` helpers expose
only controlled HUD test inputs/refresh; no gameplay path uses them.

The DOM probe was missing nested cooldown nodes, so it now tracks each existing descendant
under the selected HUD roots and deduplicates overlapping subtrees. At 180 fixed-seed
combat frames and identical expanded instrumentation, the frozen baseline is 14.03
operations/frame (13.03 style/text writes, above the 12-write guard); candidate is 2.03
operations/frame (1.03 writes), an exact-counter reduction of 85.5% total and 92.1%
style/text writes. This establishes less DOM work, not a pixel-paint or display-FPS gain.

The fixed-mode 15-pair A/B supports a narrow callback-CPU improvement: combat mean
−0.0333 ms (95% CI −0.0383…−0.0170; 15/15 pairs favor candidate; sign-test p=0.0001),
with marginal medians 0.3003→0.2623 ms and best single samples 0.2857→0.2490 ms. The
candidate same-source fixed A/A shift is −0.0060 ms (CI −0.0147…+0.0007), smaller than
the A/B effect. Fixed p95/p99 were not significant. Live rAF p95/p99 medians were
33.3/33.4 ms before and 33.2/33.4 after, but paired p95/p99 and interval-mean results
were inconclusive; no cadence or presented-FPS claim is made. Live callback p95 had a
small nominal A/B shift (−0.100 ms, CI −0.200…−0.100, p=0.0063), within same-source A/A
noise; callback p99 moved adversely by +0.100 ms (CI −0.100…+0.500), also inconclusive.
That adverse p99 and all wide rAF intervals are retained in `BENCHMARK.md`. Every run had
zero uncaught page errors and one expected network-isolated CrazyGames SDK `ERR_FAILED`
console message.

Verification on candidate commit `881e538`: `npm run ci` passed (lint, syntax, source
sync, smoke 9/9, unit tests 100/100, DOM churn, canvas ops, behavioural benchmark gate,
build/version); `npm run audit` found 0 vulnerabilities. `test:perf` reports 2.03 total
ops/frame and 1.03 style/text writes; `test:canvas` passes (combat total 817.411
ops/frame, within the existing baseline budget). The stock local `npm run e2e` could not
launch its six Playwright projects because the sandbox lacks the pinned browser
executables. A temporary local Chromium 158 override ran 16 of 18 selected Chromium and
mobile-Chrome checks successfully; the two frame-timing assertions failed the strict
<1% over-16.67-ms gate in this headless sandbox (measured mean 16.61 ms, p95 16.70 ms,
about 62% just over the threshold). This is a local environment/timing limitation, not a
functional assertion failure; the full six-project GitHub matrix later passed on run
`48731034829` (status details below).

The source commit `881e538` and the audit updates are pushed to PR #10. On the latest
head at this audit (`4162b762f3fa5ae5b9a745acde474e1615c4a59b`), PR run `48732335617`
passed the lint/smoke/unit/performance/build/security job and all six Playwright projects:
9/9 each for Chromium, Firefox, WebKit, mobile Chrome, mobile Safari, and iPad (54/54
total). The corresponding push run `48732330592` also passed. Vercel and Vercel Preview
Comments passed; Supabase Preview was skipped. CodeRabbit remains skipped because manual
review is required for this OSS repository; there is no generated review on the latest
head, and the latest generated review remains `928fc7a`. At 07:02 UTC, PR #10 was open,
mergeable, and had merge state `CLEAN`. The 07:00 UTC gate has been reached, but no merge
was performed because the manual-review gate remains unmet.

## 4. Blockers and open items

1. **GitHub Pages is off by owner decision; this is not a CI blocker.** Production is served by Vercel (project `neon-purge`, production branch `main`). `pages.yml` now reports the disabled state and skips deployment, so the workflow stays green. Enable Pages only if the owner later chooses it. See docs/PAGES_RECOVERY.md.
2. **WebKit E2E flake (#4)** is not root-caused and cannot be reproduced locally (CDN blocked). It passed on the latest six-project PR matrix (`48731034829`, 9/9 WebKit) and prior green runs (`48722526171`, `48722531919`); it failed once on `dedf5cd` by test timeout (row 19), now addressed. Retries (`retries: 2` in CI) remain the mitigation for the rest.
3. **Performance:** the latest HUD change shows a repeatable fixed-loop callback-CPU reduction (15/15 paired wins; see §3i and `BENCHMARK.md`) and fewer deterministic DOM writes. Headless live-rAF cadence did not improve detectably; no presented-FPS, physical-device, or battery claim is made. The remaining render cost still needs measurement on a physical desktop.
4. Dead-code cleanup (#9) and the E2E time-dependence (#5) are deliberately deferred.

## 3j. Hot-path allocation & wall-query pass — `arena/4b5e55d2` (2026-12-11 UTC)

New session on a fresh branch from the PR #10 merge (`3f6426cb…`), branch tip frozen
before implementation: raw `index.html` SHA-256 `78578b0a4aff…`; A/A pre-change record
`benchmarks/aa-preopt-4b5e55d2.json`, final 15-pair interleaved A/B
`benchmarks/ab-4b5e55d2-alloc.json`, exact-counter census and limits in `BENCHMARK.md`.

| Area | Verified finding | Change / evidence |
|---|---|---|
| Per-frame heap allocations | Every out-less `gridQuery` call allocated an array; one call per bullet substep put this at ~90–133 arrays per busy frame (56,000 per 420-frame seeded probe on the pre-change call path). Also: one `{x,y}` per `circleVsWalls` (≈2 per enemy per frame), one `{x,y,hit}` per player move, one damage-roll object per hit, one ghost object per moving frame, one enemy-bullet object per shot, one `{t,d}` per DPS sample plus a closure per `calcDPS`, and `{x,y}` dash patterns / blackhole-centre fallbacks in render. | 16-buffer rotating query pool (contract documented; fallback counter exposed); shared scratch records for `circleVsWalls`/`moveCircleSweptSlide`/`rollDmg`; ghost and enemy-bullet pools with the existing `__pooled` double-release guard; DPS-window record recycling; dash-pattern and nova-scratch constants. Census: fallback allocations 56,000→0; pool aliasing and live overlap 0. |
| Wall "vector loops" | `ptInWall` (per bullet substep), the ebullet wall-block scan, `circleVsWalls` (per enemy per frame) and `playerInWall`/`startSmoothPushOut` scanned all 39 walls each query — ~15k wall-rect checks per busy frame, O(entities × walls). | Wall cell index built once per arena inside `buildWalls()` (arenaVersion-stamped; rebuilt lazily if queried cold). Candidate lists restore the original wall order via `_wi` insertion sort because the sequential resolution is order-dependent. Bit-for-bit parity with the linear scan is asserted by an 800-point differential sweep per random arena. |
| O(n) kill lookups | 17 call sites ran `enemies.indexOf(e)` per kill — O(kills × enemies) per frame. | `killEnemy` accepts the object (O(1) `enemyListVersion` stamp) or the index; the stamp is equivalent to `indexOf>=0` because within one version only the dead sweep and the dead-marked evacuation remove enemies. Stale-object, index-form and double-kill no-ops pinned by tests. |

Two real bugs were caught by the new parity test during development and fixed before
push: (1) intrusive per-cell chains shared `_wnext` across the cells a wall spans,
truncating earlier cells' chains (border false negatives); (2) cell-ordered candidate
concatenation without the order-restore sort changed results for overlapping walls by
up to ~24 px. Both are documented in `BENCHMARK.md` as mutation-style evidence for
keeping the differential test.

Verification: local `npm run ci` green (lint, syntax, sync, smoke 9/9, unit 115/115,
DOM churn 2.03 ops/frame unchanged, canvas ops combat total 817.411 unchanged,
benchmark gate, build, version). Paired A/B: heap growth per cycle −2.372 MB
(12/15 pairs, p=0.035) — the only metric outside noise; all timing metrics inside the
±12 % jsdom A/A floor and reported as inconclusive with adverse medians retained. The
8 new guards fail on the frozen pre-change bundle and pass on the candidate.

## 3k. Review round on PR #11 — four verified findings, fixed and re-measured (2026-12-11 UTC)

CodeRabbit reviewed the hot-path PR (four findings; all verified against the code
before fixing):

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | The query-buffer pool rotates one slot per query; a loop that consumes a result while issuing SEQUENTIAL queries (nova killing 16+ enemies → 16+ chain queries) wraps onto the buffer it is iterating. The original invariant only counted nesting depth. | Every update loop that re-queries during consumption passes a dedicated `out` array (bullet substeps, orbital/dash/rush/laser/hazard/blackhole/thorns/aegis, blast/sword/nova/freeze); the contract comment states the correct bound (16 further queries, nested or sequential). |
| 2 | Minor | Indexed `circleVsWalls` queried only the pre-push bounds; a push can carry the circle into a cell the index never saw (reviewer's A/B-wall example), so a later wall was skipped. | Any push triggers a re-run of the original full ordered scan from the unmodified input — bit-exact by construction; the indexed pass remains the accelerator for the no-contact case. |
| 3 | Minor | The pool tests relied on `gridQueryAllocCount()`, which cannot see a wrap (all 16 slots are pre-initialised, so the fallback never fires). | The wrap is now an observable assertion: the 16th query clears a held buffer, a dedicated `out` array survives 24 queries across the wrap, and a combat probe crosses the wrap and verifies `nearestEnemy` target processing. |
| 4 | Minor (outside diff) | The material-pity wrapper resolved every `killEnemy` argument as an index, so object-form kills never advanced `__npMaterialPityKills`. | Both forms resolved without a scan; the counter advances only on an accepted live→dead transition (double-kills and stale objects excluded). Regression test added; QA exposes the counter. |

Re-measurement after the fixes: third interleaved 15-pair A/B all-noise (combat mean
medians −1.5%/−7.0%/−1.1% across the three runs; menu mean swung +11.9% then −11.5%
with identical code, and the same-source A/A control `benchmarks/aa-menu-control-4b5e55d2.json`
swings the same magnitude — machine noise, both runs retained). The direct in-bundle
census on the frozen pre-change bundle (counter patched into its own `gridQuery`)
measures 55,375/54,159 query allocations per 420-frame probe vs 0/0 on the candidate;
the final candidate's combat loop issues zero pooled queries (all loop sites use
dedicated buffers). Suite: 116/116 local, mutation evidence 9 guards failing on the
frozen pre-change bundle. CI green on PR #11 (lint/smoke/unit + six Playwright
projects), Vercel preview green, CodeRabbit check pass.

## 3l. Defect hunt after the hot-path PR (branch `arena/fb67a535-neon-purge`, baseline `84414cf`)

Method: repro scripts against the frozen pre-change bundle (`/tmp/baseline-84414cf.html`,
sha256 `3faba3d7…487a2`), then a fix, then a test that fails against an injected mutant of
that fix. Timing A/B is interleaved and seeded; **every timing delta landed inside the
established A/A noise floor** (two 15-rep same-source runs: boot −6.4 %, menu −1.9 %,
cycle −4.0 %), so no timing claim is made from them — it is recorded as noise.

| # | Class | Finding (measured, pre-fix) | Fix | Guard |
|---|---|---|---|---|
| 1 | Correctness (critical) | `CAP_ENEMIES` enforced at 2 of 4 `spawnAt` sites; six splitter generations → **434 live enemies vs cap 160** | cap moved into `spawnAt`, returns `null` | test 70 + mutant (guard removed → fail) |
| 2 | Correctness (critical) | splitter death at the cap dereferenced `null` → `TypeError` inside `killEnemy` | `if(!se)break` in the split loop | test 70 + mutant |
| 3 | Correctness (critical) | moving the cap made boss/miniboss spawns able to return `null`; both dereferenced it | miniboss declines; boss reclaims corpse slots with one in-place O(n) pass | test 75 + mutant (throws from `spawnBoss`) |
| 4 | Allocation | `glowAlphaMul`/`maxParticleMul` built a 4-element literal per call (0.170 B/call) | module constant tables | test 71 (all 4 levels × both platform branches) + mutant |
| 5 | Allocation | score difficulty multiplier literal per kill | module constant | covered by 71's table pin |
| 6 | Speed | `gridQuery` inner `push()` | index writes + one `length` trim, −24 % on a 4M-append micro-benchmark (median of 7 GC-isolated runs ×2) | test 72 pins contents/order/length for both buffer forms |
| 7 | Speed | `drawWallRect` 12 state ops/frame (per-call `save/restore`) + style-literal churn | save/restore removed (no-op translate), literals hoisted, loop centralised | canvas-ops gate (state 31.52 → 9.11) |
| 8 | Speed | rain: one `stroke()` per alpha band × 24 | 8 bands (238 → 223 ops/frame; path ops are per-drop geometry, not bands) | test 74 (one path per band, every drop in exactly one band) |
| 9 | Speed | separation loop computed `sqrt` before the compare | squared compare first, cached `e.r`, indexed loop; `e.x/e.y` kept live per push | existing separation tests |
| 10 | Observability | `__npPoolSizes` omitted the orb pool | reported | test 73 (real kill + collect paths) |

Measured non-issues (recorded so they are not "re-discovered" as bugs):

- **Orb pool 6.7 % reuse** in the canvas pass is a measurement artefact, not a bypass: that pass never collects the drops it grants (orbs are evicted only at the 280-orb cap). Through the real collect path the pool grows exactly as designed (test 73).
- **`--heap-prof` on the bundle** allocates almost nothing in game code; its top site is jsdom's `insertText` (2.0 MB of the trace). Allocation claims must come from `getCounts()`/`poolSizes()`/`poolStats()`, not from a heap profile of a jsdom run.
- **Night-eye glow merging** (`drawEnemyShape`) is a NET LOSS — `rgba()` string construction + re-parse per enemy per frame costs more than four numeric `globalAlpha` writes. Reverted; the reasoning is kept in the code.
- **`apply(arguments)` in the `update` wrapper** measured 219.0/220.2 ns vs 215.4/211.1 ns per call (≈1.7 %), not worth the churn.
- **r-neighbourhood restart inside `circleVsWalls`**: restricting the post-push re-scan to walls within `r` of the input showed 0 divergences in 400,000 randomised samples, and was still REJECTED — the `inside` branch teleports the circle to `w.x-r-1`, not to the wall surface, so a wall far outside that neighbourhood can be entered and then resolved. Equivalence is not provable, so the O(walls) restart stays.

Exact, deterministic canvas evidence (`benchmarks/canvas-candidate.json`, identical config,
counters are noise-free by construction): combat ops/frame **817.41 → 767.34 (−6.13 %)**,
state 31.52 → 9.11 (−71.1 %), transform 23.21 → 12.87 (−44.6 %), draw 121.88 → 116.88
(−4.1 %), style 219.49 → 212.18 (−3.3 %), path 421.30 → 416.30 (−1.2 %), text/blit
unchanged. Suite 124/124, CI green.

### Exact per-bucket delta vs the frozen baseline (independent runs, same config)

Only the buckets the changes touch moved; every drawing bucket on the game canvas
is bit-identical, which is the equivalence evidence for the render edits:

| canvas | bucket | baseline | candidate | Δ (100 combat frames) |
|---|---|---:|---:|---:|
| game | path | 36052 | 36052 | 0 |
| game | draw | 18299 | 18299 | 0 |
| game | text | 257 | 257 | 0 |
| game | blit | 4343 | 4343 | 0 |
| game | state | 5674 | 1640 | −4034 |
| game | transform | 4178 | 2316 | −1862 |
| game | style | 35935 | 35519 | −416 |
| rainCanvas | path | 39240 | 38340 | −900 |
| rainCanvas | draw | 1620 | 720 | −900 |
| rainCanvas | style | 1980 | 1080 | −900 |

The rain row is exactly 9 fewer strokes per frame (24 → 8 alpha bands); the state
row is the removed save/restore pairs (wall pass, arrows, trail/slash/aura
scopes); the transform row is the arrow translate/rotate. Nothing else changed —
a render regression would show up as a path/draw delta in this table.

Rejected in this pass: dropping `drawEnemyShape`'s save/restore via
`setTransform(1,0,0,1,0,0)`. It measured 521.26 → 519.50 ops/frame (−0.34 %) and
would leave `fillStyle`/`strokeStyle`/`lineWidth`/`globalAlpha`/
`globalCompositeOperation` live for every later consumer to re-set. Reverted; the
reasoning is in the code.

## 3m. Randomised soak audit — `arena/fb67a535` (2026-12-12 UTC)

Method: a seeded jsdom soak (`/tmp/fuzz/soak2.js`, harness frame clock, 4 000–5 000
frames per seed, random keyboard/mouse input) that asserted four invariants after every
frame: every live enemy is in the spatial grid exactly once, no entity carries a
non-finite field, no pooled object sits in a pool unmarked, and the pooled query pool
never falls back to allocating. Ten seeds; two defects found and fixed.

| # | Finding | Root cause | Fix / evidence |
|---|---|---|---|
| 1 | `checkGridIntegrity()` reported `missing=1` on the first spawn frame, every run (reproduced at frame 62 of seed 11) | the grid rebuild in the enemy pass runs BEFORE the dead-enemy compaction and the spawn batch; a freshly spawned enemy stays unqueryable until the next frame and the grid can still hold spliced corpses | end-of-`update()` rebuild. Soak seeds 11/12/13/14 went from 1–3 violations to 0. Guard: test 79 (fails on a mutant that drops the rebuild) |
| 2 | player hp read −10.4 / −17.3 on the corpse after a lethal hit | `damagePlayer()` and `weatherDamage()` subtract without clamping | floor at the top of `die()` (before the re-entrancy guard). Guard: test 78 (fails on a mutant that drops the floor) |

Four pre-existing guards were also intermittently failing (1-in-5 to 1-in-25 runs). Each
was a test defect and each is root-caused in `CHANGELOG.md`: the bullet-trail guard
compared a recycled pooled object against the previous owner's position, the offscreen
arrow guard depended on a spawn point that `spawnAt` clamps, the `gridQuery` guard
assumed a live run stops spawning, and the `damagePlayer` shape guard pinned an exact
argument list. After the repairs: 20 consecutive full-suite runs, 128/128 each.

Deterministic canvas counters are UNCHANGED by this section (combat total 767.34,
state 9.11 ops/frame) — the fixes add no per-frame drawing work. The review round in
§3n is what changes them (767.34 → 781.34), and that cost is itemised there.

## 3n. CodeRabbit review round on PR #12 — five real defects, four self-inflicted (2026-12-12 UTC)

The review found four regressions introduced by this PR's own render micro-churn and one
pre-existing scheduler bug. Each was reproduced, fixed, and pinned by a test that FAILS
when its fix is reverted (mutation-checked in this session, not assumed).

| # | defect | mechanism | fix | guard |
|---|---|---|---|---|
| 1 | border walls drawn with a flat end colour | the cached gradient is anchored at the wall's own origin; the fill had been moved to absolute coordinates, so it sampled outside the gradient's range | fill and stroke are drawn in a frame translated to that origin, the inverse translate replacing the removed `save()/restore()` | test 82 (border fills run under a non-zero translate) |
| 2 | teal glow bleeding into the next obstacle | the border branch armed `shadowBlur` and returned; the old `restore()` discarded it | `shadowBlur=0` before returning (a colour with blur 0 is inert) | test 82 (no wall body fill under an armed shadow) |
| 3 | player hull stroked with round joins | trail/slash passes set `lineCap/lineJoin='round'`; the removed `save()/restore()` had scoped them, and the player's own `save()` captured the leaked value | one reset per frame after the trail/slash pass | test 82 (no frame ends with rounded line state) |
| 4 | underground-mole outline at the plasma preview's width | the preview leaves `lineWidth=4*zoom`; the mole outline sets none of its own | explicit `lineWidth=2` | test 82 ordered-write replay |
| 5 | **a refused boss spawn announced a boss that did not exist** | `spawnBoss` returns `null` at `CAP_ENEMIES`, but the 1400 ms warning still showed the boss bar, `DANGER`, screen shake and boss music, and the Adventure scheduler had already set `*Spawned` — so the encounter was skipped for the rest of the run | `startBossWave` pre-checks the slot (dead enemies count as free, since `spawnAt` reclaims them) and returns silently, re-arming the flag; the deferred callback re-tests the spawn result and re-arms on a late refusal | test 83 covers both the immediate and the deferred refusal, plus a positive control that the same call succeeds with a free slot |

Also fixed: v3 checkpoints that predate `stats.dmgByCause` restored with every cause at
zero, so `KILLED BY · N%` divided a partial table by the full total (100 historical + 10
bullet read 9 % for bullet). Untracked damage is now booked as `unknown` during restore —
ADDED to the bucket the save already had, not assigned over it (a second review pass caught
that: `{bullet:20, unknown:30}` against `dmgTaken=100` totals 70 and oscillates 30↔50 across
round-trips). The invariant is `sum(causes) === dmgTaken`. Guard: test 84 (partial table,
idempotence, and a complete table preserved verbatim).

Cost of the render fixes, measured deterministically (same config, frozen `84414cf`
baseline): combat ops/frame 767.34 → 781.34 (+1.82 %; transform +8, style +6). That is the
price of drawing the borders correctly and clearing the shadow; the result is still
−4.41 % against the pre-PR baseline. Table in `BENCHMARK.md`.

Suite: **132/132**, `npm run ci` green, 4 new guards.

A methodological note from this round: `index.html` in the working tree is what the
counters measure, so a stale bundle silently invalidates a comparison. One earlier figure
in this session was taken that way and has been corrected here; `--target`-based runs are
now always compared against an explicit commit's bundle (`git show <sha>:index.html`).

## 3o. Quest accounting, i18n leaks, session-pref durability, resume/boss readouts — `arena/f048c9d7` (2026-12-12 UTC)

Baseline frozen before any edit: commit `3314e7f200d344e054980cec654ee5e47a779eb3`
(full local CI green at that tip), jsdom bench config menu 300 / combat 600 /
cycles 15 / step 16 ms / hard Classic, record `benchmarks/run-f048c9d7-baseline-3314e7f.json`.
A/B methodology, paired statistics and verdict in `BENCHMARK.md`
(§ "Continuation A/B"): timing deltas are inconclusive (boot and cycle mean
drift up consistently but inside the ±12 % A/A band; menu/combat/heap flip sign
between the two unseeded records), deterministic DOM-op counters identical; the
only work-reduction claim is the change-guarded boss-bar width write, proven by
a DOM-write spy test, not by wall-clock.

### Findings and fixes

| # | Finding | Fix | Guard |
|---|---|---|---|
| 1 | `updRerollBtn` used literal `'GOLD ' + cost` except in adventure mode → `GOLD` leaked into the vi reroll button (all VI_TEXT gold strings use `VÀNG`) | label is `TT('GOLD')+' '+cost` on every path | test "reroll cost label and gameplay gold text translate in Vietnamese" |
| 2 | `trGameplayText` translated only three fixed GOLD phrases; a standalone `GOLD` token in float text stayed English in vi | trailing `/GOLD/g → TT('GOLD')` pass, run AFTER the phrase replacements so phrase wording still wins | same test (includes phrase-precedence assertion) |
| 3 | `updateHUD` adventure branch printed raw `MUTATED ZONE` / `ENDLESS SAHARA` map names in vi | `L('MAP_MUTATED_TITLE')` / `L('MAP_SAHARA_TITLE')` (also added `"BOSS":"BOSS"` to VI_TEXT so the new literal-TT-key checker stays happy) | test "adventure HUD wave label is translated per map" |
| 4 | `attemptDash` fired `trackQuestEvent('dash')` BEFORE the direction/mana checks — DASH TRAINING (3 free dashes) completed without a single paid dash | event fires only on the paid path; the no-mana cooldown penalty is unchanged | test "failed dash attempts do not count for the DASH TRAINING quest" |
| 5 | Difficulty and game mode were not part of `saveSettings` — a reload reset both, silently | persisted on every difficulty click / `selectGameMode`; boot-time `restoreSessionPrefs` applies both with a tamper guard (integer index in range; mode ∈ {classic, adventure}) and does NOT auto-open the map panel | test "difficulty and game mode persist across reloads" (incl. tamper case) |
| 6 | CONTINUE resumed a run blind (no wave/time in the label) | `__npContinueLabel(meta)` renders `CONTINUE · (WAVE n \| map title) · mm:ss` from an extended `__npCompactSaveMeta` (gameTime/gameMode/selectedAdventureMap); single label writer (`updateContinueButton`) wired into backToMenu/die/applyLang (TDZ-safe at boot), label falls back to plain when the save dies | test "CONTINUE button shows the saved run summary" |
| 7 | Boss bar had no health feedback; the fill width was written unconditionally every frame in both `updateBoss` branches, and the name was written by `startBossWave`'s timer (wrong for resume/QA spawn paths) | `refreshBossBar(e)` renders `DANGER <variant> · WAVE n · NN%` + width mirror with change guards; label lands in `spawnBoss` itself | tests "boss bar reports a live HP percentage", "boss bar width writes are change-guarded" |

### Review round (CodeRabbit, PR #13) — eight minor findings, all valid, all fixed

1. BENCHMARK.md warmup description said 50 frames; the records and the harness use 60 menu warmup frames (combat warmup capped at 40). Corrected.
2. The A/B records ran with `config.seed: null` and pairs finished combat in different end states — the numbers are uncontrolled timing diagnostics, not "machine noise" alone. The record now says so and names what a controlled comparison needs (shared finite seed + workload-equivalence check).
3. "Every timing metric flips sign" was wrong: boot (+3.6/+2.5 %) and cycle mean (+4.3/+5.3 %) rise in BOTH records. Rewritten per metric; overall verdict stays inconclusive.
4. DOM counters are collected in one deterministic pass per arm per record, not in every repetition. Rewritten (the 0-combat-overrun claim does hold per repetition).
5. CHANGELOG named the vi mutated-map title `VÙNG ĐỒI BIẾN DẠNG`; the table ships `VÙNG ĐỘT BIẾN`. Corrected.
6. `npm run ci` does not run `npm audit` (separate script). The claim was removed and `npm run audit` is now recorded separately (green, 0 vulnerabilities).
7. **Real defect in the persistence feature**: `startFreshRun()` forces `difficulty = 1` for Adventure runs, and `saveSettings()` persisted the live value — starting Adventure after choosing HELL silently erased the preference. The persisted value now comes from `__npDifficultyPref`, written only by the difficulty buttons and the validated boot restore. Guard: the persistence test drives exactly this scenario (choose HELL → adventure run overrides live difficulty → save keeps HELL).
8. **Real defect in the restore guard**: `Number(null)`, `Number('')` and `Number(false)` all coerce to `0`, so a `{"difficulty":null}` blob restored EASY instead of keeping the NORMAL default. The source must already be a real integer (numeric 0 stays valid). Guard: the persistence test boots a `null`-difficulty blob and requires the NORMAL default.

### Cleanup pass (same branch, after the review round)

- `killEnemy` called `registerComboKill()` before its `if(!player)` guard, and every combo-reward branch dereferences `player` (`xp`/`mana`/`dmgBuff`) — a player-less kill at a combo milestone would throw before the guard could help. The call moved after the guard. Defensive-only hardening: `player` is created in `newGame()` and never nulled, so the state is unreachable in live flows; no dedicated regression test is attached (the QA surface cannot manufacture a player-less kill), recorded here instead.
- `loadAdditionalMusicTracks` (src/04) preloaded `BGM_PLAYLIST.filter(t=>t.system)` — no track has `system:true`, so it warmed nothing. The filter now matches its purpose (`t.remoteUrl&&!t.ready`); still a no-op while every track is local + pre-marked ready, correct for future remote additions.
- **Verified, no change:** the custom confirm dialog's keydown listener is already a single managed listener (removed on close, re-added on open behind a null guard) — the "duplicate closure" note was stale. The `e.dead||e.hp<=0` attribution sites in src/11 CAN overwrite a corpse's `lastHitSource` (dead enemies stay in the list until the end-of-frame compaction, so a later damage pass in the same frame re-processes them), but the overwrite is unobservable: `lastHitSource` is only consumed inside `killEnemy`'s kill path, which early-returns on dead entities, so no quest/source bookkeeping re-fires. Left as-is rather than touch the hot loop for an invisible state change.
- Test-runner hardening: the runner's FAIL lines (test/neon-purge.js report loop) are now duplicated to `stderr` in addition to the summary stdout. This preserves the failing test's identity when a tool retains stderr separately — as this session's tooling does — but does NOT help if stdout and stderr are combined into one truncated stream (both copies would be cut together).

### Seeded follow-up and negative-result investigation (same day)

A controlled seeded A/B (10 pairs, seed `20261212`, workload equivalence verified by matching counts/end state) flagged a combat-mean "REGRESSED" signal (+0.009 ms, CI [0.005, 0.015], p=0.0215). It was not dismissed: two measurement-only ablations (the `updateHUD` waveText line; the `killEnemy` call reorder) plus a seeded same-bundle A/A were run. The waveText ablation CI excludes the gap's magnitude (that line is ruled out); the kill-order ablation CI reaches +0.009 ms and does NOT exclude a per-frame cause; the A/A bounds the instrument's combat-mean envelope at ±0.014 ms. The cause is **unresolved** — candidates are the kill-order edit, bundle-level JIT/layout effects of the +7.5 KB growth, or instrument variation at its resolution edge. Recorded as an unattributed small proxy delta with an open cause, with the full evidence chain in BENCHMARK.md ("Seeded follow-up").

### Known issue (honest record)

One unreproduced test failure: the first `npm test` run after reassembling
`index.html` reported 132/133 (one FAIL line, name lost to output truncation).
Every subsequent run — the extended 140-check suite included, plus runs under
deliberate CPU load — was green. Not root-caused; no code state explains a rare
single failure and the runner prints failures inline in the summary block, so
any recurrence should be captured with `npm test > file` before debugging.
Not re-labeled as a pass: this is an open, unresolved observation.

### Verification

- `npm run ci` green end-to-end locally (lint incl. doc-count sync, smoke, 140 jsdom checks, DOM-churn, canvas-ops, bench gate, build, version). Note: `npm run ci` does NOT run the dependency audit — `npm run audit` is a separate command (`package.json`), run separately here and green (0 vulnerabilities at `--audit-level=moderate`). The GitHub workflow runs it as its own step.
- `npm run check:sync` green; `index.html` is the byte-accurate assembly of `src/00`–`src/16`.
- Two interleaved 5-pair A/B records + paired sign tests (`scripts/ab-stats.js`), both stored under `benchmarks/run-f048c9d7-ab-*.json`.

## Audit continuation — `arena/e8de8006` (2026-12-12 UTC)

Scope: all shipped runtime modules (`src/00`–`src/16`), the single-file
`index.html` shell, the local gates, the benchmark harness, and both CI/CD
workflows at the merged tip `e50e9db5aeb37874a0a5c5e10a3540078d682945`. This is
a fresh run; historical results above are not reused as this run's baseline.

### Phases (all executed)

1. **Freeze.** Verified `HEAD=e50e9db`, `index.html` sha256 `9dc45e27…`, all 17
   modules in sync, and `npm run ci` green BEFORE any source edit. Recorded the
   exact seeded config and the best/median value of every metric in
   `BENCHMARK.md` ("Frozen baseline"), plus a 10-pair same-bundle A/A noise
   floor. The immediately preceding run's merged tip is the baseline; no older
   or arbitrary historical record was substituted.
2. **Audit.** Static scan (duplicate keys, `TT`/`L` key coverage, workflow
   script validation, DOM-id wiring) plus runtime probes for boot with hostile
   storage, Vietnamese HUD output, the hidden-tab loop, death-state ownership,
   and the new feature paths. Every finding below has a reproduction.
3. **Fix + harden.** Implemented the fixes/features below, added 15 regression
   tests (140 → 155) and one real-browser E2E spec. Eleven single-edit mutants of
   the shipped bundle were each proven to fail the intended new test (M1 stale
   transition → "a death inside the entry transition stays dead"; M2 no settings
   guard → hostile-settings test; M3 literal GOLD → HUD i18n test; M4 neutered
   archive clear → archive test; M5 disabled R listener → retry test; M6 forced
   per-frame label composition → HUD format-counter test; plus five more
   mutants for the CodeRabbit round below).
4. **Optimize.** Macro: cancelled stale scene transitions (removes a whole
   class of post-death resurrections) and bounded the new archive to five
   validated records with O(1)-per-frame cost. Micro: numeric/state mirrors in
   `updateHUD()` remove ~13 short-lived string compositions per frame while
   preserving the exact change-guarded DOM-write contract.
5. **Measure.** Three interleaved seeded A/B records against the SAME frozen
   bundle (15, 10, 10 pairs) on the FINAL reviewed candidate, workload
   equivalence checked, paired bootstrap CIs and exact sign tests, deterministic
   DOM/canvas counters, and an explicit same-bundle A/A noise floor. Full
   numbers, adverse medians and the unresolved boot outlier in `BENCHMARK.md`
   ("Candidate A/B").
6. **Verify + document.** Full local `npm run ci` chain, mutation tests, docs
   count sync, CHANGELOG/README/ROADMAP/BENCHMARK/TESTING updates, then PR,
   CodeRabbit review, CI matrix and CD verification.

### Findings (verified defects)

| # | Area | Defect + reproduction | Fix |
|---|---|---|---|
| 1 | Lifecycle | Dying inside the 1200 ms entry wipe left `SceneManager.nextState='playing'` armed; `tickSceneTransition()` committed it ~1 s later and the corpse returned to `playing`. Reproduced: death at frame 0 → `state='dead'`, frame 60 → `state='playing'` with no input. `backToMenu()` already discarded these fields with a comment describing the same class of bug. | `die()` and `winAdventureMode()` discard `nextState`/`onCommit`, clear the hold, and victory cancels its pending wipe. Two guards + the retry test. |
| 2 | Boot/persistence | `np_settings_v3` = `null` threw `Cannot read properties of null (reading 'lang')` and killed boot; finite hostile values installed `vol 9` (throws `IndexSizeError` on a real `HTMLMediaElement.volume`), `gfx 99` (undefined glow multipliers), `fpsCap -5` (render throttle disabled). | `__npSanitizeSettings()` runs once before every consumer; clamps ranges, whitelists FPS presets, keeps unknown keys, leaves `difficulty`/`gameMode` to the existing null-rejecting restore. |
| 3 | i18n | A Vietnamese session rendered `GOLD 0`, `LVL 1`, `RELOAD`, `NO MANA` in English; a mid-run language switch never repainted them because the cache key ignored locale. | All six HUD labels route through `TT()`/`L()`, with per-label and per-skill locale mirrors. |
| 4 | Hot path | `updateHUD()` composed ~13 label strings per frame only to compare them to the previous string. | Numeric/state mirrors compose only on a real change; `__npHudFormatCount()` proves 0 compositions over 25 steady refreshes / 30 live frames. |

### Features / upgrades (≥2)

- **Top-5 run archive** — bounded, tamper-guarded leaderboard of completed runs
  (death + victory), localized collapsible menu panel, `ARCHIVE RANK #n` on the
  death screen, one storage key integrated with clear-all-data and CrazyGames
  migration, zero per-frame DOM work.
- **Instant keyboard retry** — `R` on a settled death screen, with guards for
  ads, input locks, dialogs, the death wipe and data wipes; localized hint.
- **Top-3 damage breakdown** — upgrade of the single `KILLED BY` row, shares of
  the same `dmgTaken` total.
- **Boot settings schema guard** — see finding 2.

### Negative / unresolved signals (kept visible)

- All three final seeded A/B records are **inconclusive for timing/memory**:
  every sign test `p >= 0.1094`, and boot/menu/p95/cycle/heap flip sign between
  records. Rep1 arm medians were adverse (combat p99 +17.5 %, cycle mean +4.4 %,
  boot +2.2 %) and are reported, not discarded. Rep1 flagged cycle mean as
  "worse (CI only)" and rep1/rep2 flagged heap as "better (CI only)"; rep3
  flips the cycle signal and every paired median difference is inside that
  metric's same-bundle A/A interval, so neither is a real effect. The one
  outlier kept explicit: rep1 boot (+13.008 ms) exceeds the A/A upper endpoint
  (+9.368 ms) but flips sign in rep2/rep3 with a wide CI. Rep3's
  menu/combat-mean "better (CI only)" is NOT claimed as a speedup (inside the
  A/A envelope, not significant elsewhere). No speedup or regression claim.
- `scripts/canvas-ops.js` menu `path`/`total` is non-deterministic in BOTH arms
  (sky-phase drift); only the bit-identical combat buckets are compared.
- Hidden-tab loop duplication was probed and **rejected as a finding**: the
  single `setTimeout → requestAnimationFrame` continuation keeps exactly one
  pending chain (probe: 1 queued rAF before hide, 1 pending wakeup timer, 1
  after wake, 1 re-queued). No speculative change was made.
- Physical-device rendering, GPU/paint cost and the real-browser E2E matrix are
  not executable in this sandbox (`cdn.playwright.dev` is outside the network
  allowlist). CI executes the six-project Playwright matrix; the CD check is
  reported separately. No desktop FPS claim is made.

### CodeRabbit review round (PR #14)

Requested `@coderabbitai review`; the bot returned eight inline findings
(minor severity). Each was verified against the shipped code before changing
anything; all eight were valid and fixed:

1. `BENCHMARK.md` documented `--step`, `--warmup` and `--dom-churn-seed` CLI
   flags that `scripts/bench.js` does not accept. Replaced with the real
   command and a note that those values are harness constants in the report's
   `config` object.
2. The claim "all deltas sit inside the A/A floor" was false (run 2 boot
   +12.215 ms > +9.368 ms; run 1 combat p95 +0.017 ms > +0.016 ms; run 2
   combat mean +0.005 ms > +0.003 ms). Corrected in BENCHMARK.md, this audit
   and the PR body; the A/A floor is a 10-pair estimate, not a hard bound, and
   the inconclusive verdict is unchanged.
3. Mobile cooldown labels/clip strings were still composed per frame, so the
   zero-composition claim was too broad. Both paths are now cached and the
   label counter covers them; the doc distinguishes labels from quantised CSS
   clip values.
4. The candidate canvas record was attributed to the baseline commit. Final
   records now carry the measured candidate commit SHA via `--commit`.
5. **A revived run could occupy two archive slots** — both revive paths now
   withdraw the death's provisional row; a fresh run drops the reference but
   keeps genuinely completed rows.
6. **A failed storage write still published a rank** — the next top-five array
   is committed only after `saveJSON` succeeds.
7. **Cooldown key/text rounding mismatch** (1160 → 1150 ms) — both derive from
   one integer-tenths value.
8. **Victory results were dismissible with `R`** — retry now requires
   `#deathOverlay.show`.

Five more guards (tests 150–154) plus extended static wiring checks; five
additional mutants fail exactly those guards. Suite 155/155; CI matrix green.

### Final verification state

- `npm run ci` green: lint (155 unit / 9 smoke doc-count sync), smoke 9/9,
  155/155 unit checks, DOM-churn budget, canvas-op budget, benchmark gate,
  production build, version consistency; `npm run audit` 0 vulnerabilities.
- 11 single-edit mutants each fail their intended new guard; six from the
  initial fix round, five from the CodeRabbit round.
- CI on PR #14: lint/unit job pass; Playwright E2E pass on all six projects
  (chromium, firefox, webkit, mobile-chrome, mobile-safari, tablet-ipad);
  CodeRabbit review pass with all 8 inline findings resolved; Vercel preview
  pass.
- Final A/B + canvas records attribute the candidate to commit `d1fe982` and
  the frozen baseline to its exact SHA-256, with three paired records.

## Fresh audit continuation — `arena/ca9cf8c9-neon-purge` (2026-12-13 UTC)

This continuation began at `9f2395f3701d1d4b4100da0e840cbe85ed2a923b` with a
clean tree. The actual pre-change bundle was benchmarked before edits and is
recorded in `benchmarks/run-prechange-9f2395f.json`: exact `index.html` SHA-256
`90139b6d15ab777e2e99050ba71566ee1a8178b7cd2689e53064ff88b43b4d84`; 15 fresh
child processes, 300 menu frames, 600 combat frames, 15 cycles, 16 ms steps,
60 warm-up frames, Classic/Hard, Node v22.22.3, Xeon 2.60 GHz / 2 vCPU. Timing
scope is jsdom logic/DOM cost, not browser paint/GPU/FPS. Median baseline:
boot 347.44 ms, menu mean 0.0721 ms, combat mean 0.1840 ms / p95 0.3177 ms,
cycles mean 10.294 ms, heap growth 3.456 MB, DOM churn 2.033/frame, and zero
combat frames above 16.67 ms. This replaces no historical records; the stored
JSON preserves all 15 repetitions for paired analysis.

### Findings and changes in this continuation

- **Map-selection input was interpolated into a CSS selector before validation.**
  `window.selectAdventureMap()` is a public entry point; an unexpected identifier
  could throw a selector syntax error, and selection state could be changed
  before later required markup was checked. It now allowlists `mutated` and
  `sahara`, resolves only fixed selectors, validates card/art/detail modal first,
  and returns `false` without mutation on invalid or incomplete input. Regression
  coverage includes hostile selector text, unknown maps, and missing modal DOM.
- **Auto-fire could only target the nearest enemy.** Added persisted, schema-
  validated `nearest` / `elite` / `boss` priority with nearest-target fallback
  when no preferred enemy is alive; priority and fallback resolve in one
  spatial-grid pass, and target indicator and firing aim share the selector. `O` toggles auto-fire and `V` cycles priority; repeated keydown
  events are ignored. English/Vietnamese control hints and tutorial text, settings
  UI, and regression coverage are included.
- **Benchmark provenance defect:** the A/B summary printed the candidate commit
  as the baseline commit. The runner now accepts `--baseline-commit`, records it
  separately, prints both commit IDs and full bundle hashes, and explicitly marks
  missing baseline provenance as unspecified. The paired-stats reporter now also
  preserves and prints both commits and bundle hashes. The first output was discarded;
  the corrected paired run is preserved in `BENCHMARK.md` with its same-bundle
  control and later reporting-format replay. A regression assertion pins the labels.
- Full audit additionally re-reviewed all 17 source modules, game-loop/input,
  spatial grid, storage, save/restore, economy/crafting, quests/weather, rendering,
  audio, responsive/mobile input, platform lifecycle, benchmark harness, test
  harness, and both CI/CD workflows against the current branch; no TODO/FIXME
  markers were found. Existing baseline gates before edits were smoke 9/9,
  lint clean, unit 155/155, DOM/canvas budgets OK, bench gate OK, build/version
  OK, and audit 0 vulnerabilities.

At this checkpoint, unit tests are 157/157; local `npm run ci`, audit (0
vulnerabilities), source assembly, DOM/canvas budgets and version/build gates
pass. The feature-change 30-pair A/B and 15-pair same-bundle A/A are preserved
in `BENCHMARK.md`; no timing/memory win is claimed. The early 15-pair boot CI-only
adverse signal was not reproduced at 30 pairs and is inside the wide same-bundle
A/A variability. The adverse medians (boot, combat p99, cycles, heap) remain
explicitly documented. Local Playwright E2E could not launch because no browser
executables exist in this sandbox; CI installs them. Remote CI and CodeRabbit
review are pending; no PR has been opened yet. This is not the final mission
report: continue the audit, obtain browser CI/review, address findings, and do
not merge before 07:00 UTC.

### Platform profile preference restore fix (2026-12-13 UTC)

A second lifecycle pass found that delayed CrazyGames profile settings applied
reduced motion but did not synchronize the allowlisted `autoTargetMode`. The
validated value now updates the runtime priority when the platform profile is
reloaded, and the regression checks both the effective setting and subsequent
settings persistence. Commit `55c846f` (full SHA in git history); tests: 157/157.
`npm run ci`, `npm run audit` (0 vulnerabilities), and `git diff --check` all
passed after the fix. PR #15's original CI passed unit/lint/smoke and four
Playwright projects; WebKit was still pending at the last poll. CodeRabbit was
processing the review. These results refer to PR's prior pushed tip, not yet to
`55c846f`; the new commit still needs push and remote CI/review.

A separate identical-condition A/B was made for the profile follow-up using the
exact preceding HTML bundle (`45f252c`, SHA-256
`ec8346f17181a6bacecd20d47e797c33499bbebf3e808d81865778ca0960cd98`) and
candidate HTML (`55c846f`, SHA-256
`a93557acc40f8c0aa8d34851ff53a6e343efc91e5c9422f019aaee5b4d8dfbf4`). The
30-pair unseeded analysis has no significant p<0.05 result; its p95 paired CI
crosses zero, while a first 30-pair run briefly flagged +0.015 ms p95 with a
CI above zero. A repeated 30-pair, seeded run, and same-bundle A/A did not
replicate significance. That adverse signal and false-positive A/A results are
retained, not erased. Full records and all values are in `BENCHMARK.md`; no
runtime-speed improvement is inferred (the profile fetch path is not exercised
by this benchmark). The source fix and benchmark records were subsequently
pushed in commits `55c846f901f120a8fdd105b27212530980284a49` and
`334b1306d18c93cf2c73e77b92028fba88cc1039`; remote CI for `334b130` passed
all six Playwright projects, lint/smoke/unit, and Vercel preview.

### CodeRabbit review findings and provenance hardening (2026-12-13 UTC)

CodeRabbit's five actionable comments against `939fdea` were verified. The
CrazyGames `autoTargetMode` restore issue was already fixed and regression-tested
in `55c846f`. The remaining four benchmark-tooling issues were valid and are
fixed in the commits recorded on this branch:

- Missing or option-shaped values for any value-taking `scripts/bench.js` flag
  now fail during parsing instead of consuming the next option as a value. Repeat,
  frame, and cycle counts must be positive safe integers; seeds must be safe
  integers, so `Infinity`, `NaN`, fractional counts, and accidental zero-work
  runs are rejected before benchmark processes start. A/B mode rejects mixed
  target flags, duplicate arms, and baseline provenance without an A/B run. The
  report runner, behavior gate, canvas probe, and boot microbenchmark reject
  unknown/missing options and invalid/non-finite run counts before their
  measurement loops or subprocesses. Both paired-stats CLIs reject missing
  output paths and unknown flags. The gate's formerly accepted but ineffective
  `--json` switch was removed; its child report output remains an internal file.
- Provenance is emitted only when the exact measured `index.html` bytes match
  the named git revision; aliases and abbreviated hashes are normalized to the
  full commit SHA. An external file cannot inherit the harness checkout's `HEAD`;
  without explicit matching metadata its commit is `null`.
- New benchmark reports and paired-stat outputs label provenance schema 2 and
  store explicit `candidateCommit` and `baselineCommit`. `ab-stats.js` treats
  the ambiguous legacy `commit` as baseline provenance only; pre-schema-2
  candidate provenance remains unknown and is labeled schema 1 in its output.
- Reproduction commands now pass baseline and candidate semantics correctly;
  the obsolete `e3d238a` command was removed because that commit is absent from
  this checkout and cannot verify baseline bytes.

Regression coverage now checks option parsing (including a negative numeric
seed and clean CLI failure), matching/mismatching commit-to-bundle provenance,
no inferred HEAD for external paths, and legacy/transitional stats records. The
auto-target regression also covers miniboss eligibility, zero-HP bosses and
submerged elites being excluded, nearest fallback when no preferred target is
alive, pins the priority selector to exactly one `gridQuery` call via its
AST, and verifies hotkey wraparound plus repeat-safe auto-fire toggling. The
Playwright priority-setting test now covers desktop hotkeys and the touch settings
path rather than skipping the entire feature test on mobile projects. On
2026-12-13, benchmark reduction was extended to preserve per-run summaries and
minimum values for every lower-is-better sample (including heap-in-use, RSS,
frame counts, death-screen timing when present, and all menu/combat/cycle
quantiles). The comparison CLI now lists those fields explicitly. Regression
tests check multi-run minima, absent/non-finite samples, and null handling. A
fresh 30-pair A/B and same-bundle A/A replay uses byte-verified bundles and the
unchanged config documented in `BENCHMARK.md`; no performance claim is made. A
repository-wide check confirmed all 11 schema-2 report arms match their named
Git bundle hashes. A renamed A/A report was found to have a stale `file` path in
its sidecar; the sidecar was regenerated, and a new `check:benchmarks` CI validator
now recomputes every schema-2 paired analysis and compares the full result,
including path, commits, and arm hashes. All 11 paired-stats files now match
byte-for-byte. A regression fixture confirms a stale report path is rejected.

Stress testing found a second intermittent test issue: the boss-bar width assertion
advanced the full game for five frames after changing HP, so unrelated gameplay
updates could produce additional valid width changes. It now calls the actual
`refreshBossBar()` through a QA-only hook repeatedly and asserts one write for one
rounded HP change. The grid-order regression also relied on wall-processed spawn
coordinates landing in different spatial rows; fixtures now set exact positions
in distinct rows and explicitly rebuild the grid before checking cell-major order.

A source audit of those regressions found a gameplay bug: submerged Moles are
represented as `dive: true` plus sibling `under: true`, not `dive.under`. The
nearest and priority selectors now check the shipped representation. Regression
coverage starts with an indexed grunt, mutates it to the real Mole field shape,
and verifies a submerged elite is ignored (so grid exclusion cannot mask the
selector filter). The auto-target fixture now forces a random elite promotion,
asserts it happened, and clears the flag for deterministic role coverage. Fifteen
consecutive suites passed after the first flake fix, five more with the forced
reproducer, and ten full-suite reruns passed after all current fixes. Local
`npm run ci`, `npm run audit` (0 vulnerabilities), and `git diff --check` also
passed before the final push.

A push workflow at `d406eca` had one unit-suite failure at the random elite
test while the same-SHA PR run passed; the GitHub log endpoint returned EOF,
but the failure was reproduced locally and fixed. Both push and PR CI runs for
`2dcafd8` subsequently passed all six Playwright projects, the full quality job,
and Vercel. Final verification on `9f5a2d7` is now complete: both current-SHA CI
runs passed the full quality job and all six Playwright projects, the Vercel PR
check passed, and the exact-SHA Vercel deployment reached READY with the branch
alias assigned. GitHub reports the PR clean and mergeable against the current
`main` base (`9f2395f`); the worktree is clean. Ten additional consecutive full
suites passed after strengthening the nearest-mode submerged-target assertion.
The refreshed CodeRabbit request was skipped due quota; the earlier actionable
findings were addressed. The first review could not analyze assembled
`index.html` (ast-grep timeout), so its coverage is limited to the source files
it processed.

## Feedback-path audit — `arena/dd05abfd-neon-purge`, baseline `b1d2b6c` (2026-12-14 UTC)

Scope: the phases a player touches but the previous audits did not — localized feedback,
assistive-tech exposure, the spatial grid across run boundaries, and object-pool reset. The
baseline was frozen from `git show b1d2b6c:index.html` (sha256 `f790567a…96e8`) before any
product file was edited.

### Findings, root causes, and the guard added for each

| # | Finding | Root cause | Evidence | Guard |
|---|---|---|---|---|
| 1 | Banners never translate. `showBanner()` wrote its argument straight into `textContent`, and 11 call sites pass hardcoded English (`'MINI-BOSS INCOMING'`, `'ABILITY UNLOCKED'`, …). | The banner path predates the `TT()` registry and no call site wrapped its literal. | probe read `#banner` text after triggering each banner through `__npQA` | `bannerTextForTest()` + suite case; `trBannerText()` is inert for call sites that already pass `TT()`, so no double translation |
| 2 | `trGameplayText` matched only 8 literals. | Registry was built for float-text phrases only. | direct calls, 25 uncovered phrases enumerated | registry extended to 25 phrases, longest-first single alternation, per-locale cache |
| 3 | Quest widget fully English in `vi` — titles, the `MAIN`/`SIDE` prefix, `COMPLETE!`. | `QUEST_POOL` entries carry a literal `title`, and the renderer used it directly. | `textContent` diff before/after `langToggle` | `__npQuestLabel()` resolving `Q_<id>` keys; parity test asserts both `LANG` tables carry them |
| 4 | Quest renderer created **13 elements per call**, ~18 nodes per kill. | `updateQuestUI()` rebuilt the whole subtree instead of writing changed fields. | `scripts/quest-dom-cost.js`: 3121 `createElement` per 240 changes | committed budget `npm run test:quest-dom` (≤12); measured 0 |
| 5 | Stale spatial grid after reset: `gridQuery()` returned entities from the previous run (`entries=2, alive=0`). | `newGame()` sets `enemies=[]` but never touches the grid; the rebuild lives in `update()`, which is skipped while an ad interstitial holds the loop. | probe against grid accessors | `clearGrid()` in `newGame()` and in the UFO evacuation clear; static guard asserts both |
| 6 | `newGame()` documented "clear object pools" but cleared 3 of 5; `ebulletPool`/`ghostPool` retained 30 objects across a run boundary. | two pools were added to `POOL` later and the reset list was not extended. | `window.__npPoolSizes` | all five cleared; static guard names each pool so a dropped one fails |
| 7 | 24 static `aria-label`s had no locale path. | markup hardcodes English; `applyLang()` only touched text nodes. | markup grep vs `LANG` | `data-aria-key` + `applyLocalizedAriaLabels`; new `scripts/lint.js` check rejects both an untagged static label and a key absent from either table |
| 8 | `#banner` and `#achieveToast` were invisible to assistive tech (no `role`, no `aria-live`). | they were styled as visual-only overlays. | computed attributes | `#npAnnouncer` polite status region + `announceGameplay()` with 700 ms dedupe |
| 9 | **Pre-existing** suite flake, ~1 run in 5. | `QUEST_POOL` can roll `combo_reach` into the side slot a combo probe occupies, producing two identical `COMBO CHAIN` titles that the assertion then found ambiguous. | 10 consecutive runs before and after | `setComboQuestProbe` pins `side=[probe, MATERIAL SCAVENGER filler]`; 10 consecutive full-suite runs at 187/187 after |

### A claim I made and then retracted

I first added `releaseEBullets(ebullets); releaseOrbs(orbs)` to `restoreRunSnapshot`, on the
reading that a checkpoint resume leaked live entities into the pools. It does not:
`restoreRunSnapshot` delegates to `newGame()` first, which **reassigns** `orbs`/`ebullets`, so
the release ran over empty arrays (`__npPoolSizes().orbs === 0` after the call). The change was
unreachable code and `releaseOrbs` had no other caller; both were removed and the test rewritten
to assert the actual contract — a resume discards the previous run's entities without pooling
live ones. The real pool defect was #6, on the other side of the same code path. Writing the
test is what caught the reasoning error.

### Benchmark-method finding

The 9-pair A/B reported `cycle mean −12.4 %, p = 0.039 (IMPROVED)`. The same comparison at 21
pairs put that metric's CI across zero, and an A/A control over **byte-identical** files printed
−7.7 % menu-mean and +54 % heap deltas at the same significance. Small-n paired results on this
box are not evidence, and the earlier verdict is withdrawn rather than quietly dropped. The
quest optimization is now priced with a counter that has no noise at all.

### Follow-ups found while auditing this round's own code

| # | Finding | Root cause | Guard |
|---|---|---|---|
| 10 | A repeated banner produced **no announcement at all**. | The live region dedupe correctly allowed a repeat after 700 ms, but wrote the *identical* string; assistive tech announces a **change**, so a same-value write is silent. Second boss of a run = nothing spoken. | Writes now alternate a zero-width space (neither rendered nor spoken), so every accepted announcement is a real mutation. Verified by mutation: reverting the alternation fails the new case. |
| 11 | `__npQueryAllocs` was **dead instrumentation** presented as a safety net. | The pool is a pre-filled ring: `if(!result)` can never be true, so the counter that the comment said would reveal "live query depth exceeded the pool" always read 0. An overflow recycles buffer 0 *silently* — that is the hazard, and the counter could not see it by construction. | Comment corrected to state what the counter can and cannot detect. The real contract is now pinned two ways: a runtime test asserting the ring recycles a buffer at exactly `__NP_QUERY_BUFS` further queries (measured: 16), and an AST inventory that fails on any new `gridQuery()` call site that does not pass its own `out` buffer. |

Two lessons worth keeping: the text-based scanner I first wrote for #11 matched the
literal `gridQuery()` inside a prose comment, and the comment-stripping pre-pass then
silently swallowed real statements (a `/*` inside a string opens a block), losing two
legitimate entries. Both failure modes disappeared by parsing with acorn — which the repo
already declares as a devDependency. A contract expressed in prose in the source cannot be
grepped for; it has to be parsed.

### Review round on PR #17 — one real defect, in code added this round

Codex flagged `src/03-storage-i18n-graphics.js:387` (P2): the streak cell rendered
`String(day.dayOfMonths % 10)`. Confirmed and fixed in `46b6424`. `dayOfMonths` is already
`cursor.getUTCDate()` — a 1-31 number with no leading zero to strip — so the modulo served
no purpose and broke the 10th, 20th and 30th, all of which rendered `0`, while 1/11/21 became
indistinguishable. Today's window rendered `8 9 0 1 2 3 4`; it now renders `8 9 10 11 12 13 14`.

Worth noting about the guard, not just the fix: the assertion compares each cell's text to
that cell's own `dataset.date` instead of a literal, so it holds whatever day the window lands
on. Reintroducing the modulo fails the suite with `cell for 2026-12-10 shows "0", expected
"10"` — the mutation test is what proves the new assertion has teeth.

This finding also exposes a gap in my own earlier verification of this feature. The hostile-input
probe checked cell classes, aria-labels and node counts, but never the *text* of a missed cell,
which is the one thing a player actually reads. A feature verified by structure alone can ship a
display bug that every test passes.

### Limits

- Frame timings on this 2-core sandbox have a ±12 % A/A floor; nothing here is a browser FPS,
  paint, GPU or input-latency claim.
- Playwright cannot launch locally (no managed Chromium; `npx playwright install chromium`
  fails against the sandbox egress allowlist), so the two new E2E specs are validated only by
  this PR's Actions matrix.
- The announcer is verified by DOM role and computed clip-path, not by a physical screen reader.
