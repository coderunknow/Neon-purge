# NEON PURGE — audit & improvement plan (working scratch → removed before merge)

## Baseline (frozen before any change)

- Commit: `3f240fcf7b0c8f7b0b389e9cf347d38f140903dd` (branch `arena/4c82f595-neon-purge`, = PR #4 head)
- Runtime: node v22.22.3, 2 vCPU Intel Xeon @ 2.60GHz, 3.9 GB RAM, Linux 6.1
- `index.html` sha1 prefix: stored in `.bench/baseline.json` when the first A/B run is made.

## Verified problems (evidence collected)

### CI/CD
1. `playwright.config.js` requires `@playwright/test`, but `package.json` only depends on
   `playwright`. `npx playwright test --list` fails with `Cannot find module '@playwright/test'`.
   CI E2E jobs fail ~0.3 s after "Production build" — this is the root cause of the red matrix.
2. CI E2E step carries leftover `DEBUG: pw:browser,pw:launcher,pw:server` (removed debug commit
   missed the env block).
3. Node versions differ per job (`20` in lint-and-test vs `24.15` in e2e); Node 20 is EOL.
4. `npm audit --audit=moderate` is not a valid npm flag (should be `--audit-level`).
5. No `concurrency` group → stale runs keep burning runners.
6. Docs claim 17 / 33 checks while the suite runs 41 → drifting, unverifiable numbers.
7. No regression guard for the dependency that broke CI (check #1).

### Runtime (measured with instrumented jsdom, 200 combat frames)
Per-frame DOM work today:

| op | /frame |
|---|---|
| `querySelector('.mCd' / '.cd' / '.kb' / '.mLetter')` | 21.0 |
| `classList.*` | 38.5 |
| `setAttribute/removeAttribute` | 8.0 |
| `getElementById` | 5.5 |
| inline style + textContent writes (sampled HUD ids) | 16.0 |

All of it is unconditional even when the value did not change. In a canvas game every one of
those writes is a style/attribute invalidation on the main thread — the classic cause of
mobile frame drops while `update()` itself is cheap.

### Tooling
8. `scripts/bench.js` never exits (rAF re-arm + `document.hidden` `setTimeout`), so it has to be
   killed by a timeout; results are therefore unreproducible in CI.
9. Harness stubs are duplicated ~320 lines across `test/neon-purge.js` and `scripts/bench.js`.
10. `BENCHMARK.md` compares runs from commits that are not in this branch (`0498d22`, `4c05b9a`,
    `10e5803` do not exist here) → baseline is unverifiable.

## Work plan
1. Shared harness module (single source of truth for jsdom boot).
2. Reproducible A/B bench: fresh child process per repetition, median of repetitions, JSON.
3. Freeze baseline with the new harness (same commit, identical config).
4. Fix per-frame DOM churn with change-detection; verify with deterministic op counters + timing.
5. Fix CI (dependency, env, node versions, concurrency, audit flag) + add regression checks.
6. Strengthen tests (DOM-churn budget, grid integrity, bench termination, workflow guards).
7. Sync docs.
8. CodeRabbit review + address findings.

## Progress log

### Done
- Shared harness `scripts/lib/harness.js` (removes ~320 duplicated stub lines between
  `test/neon-purge.js` and `scripts/bench.js`).
- Reproducible bench: `scripts/bench.js` — fresh child process per repetition, median of N,
  always terminates (`process.exit`), reports deterministic DOM-op counters, A/B mode.
- Frozen pre-change baseline in `benchmarks/pr4-baseline.json` + `benchmarks/baseline.json`.
- Runtime: per-frame DOM churn 90.5 -> 8.53 ops/frame (-90.6%); combat mean -50..-60%.
- `renderBG()` no longer repaints the animated menu sky on the death screen.
- CI: added `@playwright/test` (was MODULE_NOT_FOUND -> every E2E job died instantly),
  removed leftover `DEBUG: pw:*`, single Node 22 everywhere, `--audit-level` (was the
  non-existent `--audit=moderate`), concurrency group, timeouts.
- `scripts/check-version.js` replaces two inline `node -e` copies in the workflows.
- `scripts/bench-gate.js` + `tests/dom-churn.js` + `scripts/lint.js` guards
  (workflow scripts/flags, playwright resolvable, doc counts match reality).
- Suite 41 -> 50 checks (grid integrity, gridQuery radius, idle HUD, panel-open state,
  version helper, bench termination, playwright config, workflow scripts, no debug leftovers).
- Docs synced (17/33/9 -> 50 unit / 10 smoke).

### Verified NOT bugs (checked, no change made)
- `gridQuery()` clamp arithmetic is correct at every world edge (proved by enumeration).
- Menu means are jsdom noise; boot times are identical within noise (no regression).

### Open
- Boot-time `installInterfaces` (jsdom-internal) dominates boot; not game code.
- E2E cannot run in this sandbox (no browser binaries, CDN blocked) -> must verify on CI.
