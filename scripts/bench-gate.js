#!/usr/bin/env node
/**
 * NEON PURGE — behavioural benchmark regression gate.
 *
 * Runs the reproducible A/B benchmark core (scripts/lib/measure.js) against the
 * current index.html and fails when a metric regresses past the budget recorded
 * in benchmarks/baseline.json. Budgets are intentionally loose (2x for timing)
 * because CI runners are shared and noisy; deterministic counters (DOM ops) use
 * a tight budget because they have no measurement noise at all.
 *
 * Usage:
 *   node scripts/bench-gate.js                 # gate against committed baseline
 *   node scripts/bench-gate.js --update        # rewrite the committed baseline
 *   node scripts/bench-gate.js --repeat N      # more repetitions (slower, tighter)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { DETERMINISTIC_PROBE_SEED } = require('./lib/measure');

const ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(ROOT, 'benchmarks', 'baseline.json');
// The pre-change build measured at the start of this work; the gate proves the
// change is a real improvement, not merely "not slower".
const PR4_BASELINE_PATH = path.join(ROOT, 'benchmarks', 'pr4-baseline.json');
// Minimum improvement the gate demands on the deterministic counters. These are
// exact (no timing noise), so a strict threshold is safe.
// key -> [measured field on domChurnPerFrame, required fractional reduction]
const MIN_IMPROVEMENT = {
  domOpsPerFrame: ['total', 0.5],
  querySelectorPerFrame: ['querySelector', 0.9],
  styleWritesPerFrame: ['styleWrites', 0.5],
  classListPerFrame: ['classList', 0.5],
};

function parseArgs(argv) {
  const args = { repeat: 2, update: false, json: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repeat') {
      const value = argv[++i];
      const repeat = Number(value);
      if (!value || !Number.isSafeInteger(repeat) || repeat <= 0) throw new Error('--repeat requires a positive safe integer');
      args.repeat = repeat;
    } else if (a === '--update') args.update = true;
    else if (a === '--json') args.json = true;
    else throw new Error(`unknown option: ${a}`);
  }
  return args;
}

function median(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function sourceCommit() {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : 'unknown';
}

// True when the working-tree index.html is byte-identical to the one committed
// at HEAD. Measurements of anything else cannot be attributed to HEAD.
function indexMatchesHead() {
  const work = spawnSync('git', ['hash-object', 'index.html'], { cwd: ROOT, encoding: 'utf8' });
  const head = spawnSync('git', ['rev-parse', 'HEAD:index.html'], { cwd: ROOT, encoding: 'utf8' });
  return work.status === 0 && head.status === 0 && work.stdout.trim() === head.stdout.trim();
}

// Single source for the gate's measurement config: the child run AND the
// baseline record read these, so a recorded config is always the one measured.
// cycles must equal the frozen baseline's (15): the cycle budget compares means.
const GATE_CONFIG = { menuFrames: 300, combatFrames: 600, cycles: 15, stepMs: 16, mode: 'classic', difficulty: 'hard' };

function runOnce() {
  const child = spawnSync(process.execPath, [path.join(__dirname, 'bench.js'), '--target', 'index.html',
    '--repeat', '1', '--menu-frames', String(GATE_CONFIG.menuFrames), '--combat-frames', String(GATE_CONFIG.combatFrames), '--cycles', String(GATE_CONFIG.cycles), '--json', path.join(ROOT, '.bench', `gate-${process.pid}.json`)],
    { encoding: 'utf8', timeout: 600000, cwd: ROOT });
  if (child.status !== 0) throw new Error('bench run failed: ' + (child.stderr || child.stdout));
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, '.bench', `gate-${process.pid}.json`), 'utf8'));
  return raw.results.target;
}

/**
 * Compare one measured snapshot against the baseline with per-metric budgets.
 * Returns a list of {name, value, limit, ok} rows.
 */
function compare(measured, baseline) {
  const rows = [];
  const push = (name, value, limit, note) => {
    const ok = !Number.isFinite(limit) || value <= limit;
    rows.push({ name, value, limit, ok, note: note || '' });
  };
  // Deterministic counters: tight budget (they cannot vary between runs).
  const dc = baseline.domChurnPerFrame;
  const md = measured.domChurnPerFrame;
  if (dc && md) {
    push('DOM ops/frame', md.total, dc.total * 1.05);
    push('  querySelector/frame', md.querySelector, Math.max(2, dc.querySelector * 1.05));
    push('  classList/frame', md.classList, Math.max(8, dc.classList * 1.05));
    push('  attribute ops/frame', md.attributes, Math.max(2, dc.attributes * 1.05));
    push('  style/text writes/frame', md.styleWrites, Math.max(12, dc.styleWrites * 1.1));
  }
  // Timings: shared runners are noisy, so allow 2x before failing.
  push('boot (ms)', measured.bootMs, baseline.bootMs * 2);
  push('menu mean (ms)', measured.menu.mean, baseline.menu.mean * 2);
  push('combat mean (ms)', measured.combat.mean, baseline.combat.mean * 2);
  push('combat p95 (ms)', measured.combat.p95, baseline.combat.p95 * 2);
  push('cycle mean (ms)', measured.cycles.mean, baseline.cycles.mean * 2);
  // Memory: heap growth across cycles is noisy; allow baseline + 40 MB.
  push('heap growth (MB)', measured.heapGrowthMB, baseline.heapGrowthMB + 40);
  return rows;
}

let args;
try { args = parseArgs(process.argv); }
catch (error) {
  console.error('BENCH GATE:', error.message);
  process.exit(2);
}
console.log('NEON PURGE benchmark gate');
console.log(`  repetitions: ${args.repeat}`);

const runs = [];
for (let i = 0; i < args.repeat; i++) {
  process.stdout.write(`  run ${i + 1}/${args.repeat} … `);
  runs.push(runOnce());
  process.stdout.write('done\n');
}
const domChurnSignatures = runs.map((run) => JSON.stringify(run.domChurnPerFrame || null));
const domChurnStable = domChurnSignatures.length === args.repeat && domChurnSignatures.every((signature) => signature === domChurnSignatures[0]);

// Best value per metric across repetitions (minimum, all metrics here are
// lower-is-better). Using the best run keeps the gate stable on noisy runners
// without ever hiding a real regression (a real regression moves every run).
const measured = {
  bootMs: Math.min(...runs.map((r) => r.bootMs)),
  menu: { mean: Math.min(...runs.map((r) => r.menu.mean)) },
  combat: { mean: Math.min(...runs.map((r) => r.combat.mean)), p95: Math.min(...runs.map((r) => r.combat.p95)) },
  cycles: { mean: Math.min(...runs.map((r) => r.cycles.mean)) },
  heapGrowthMB: Math.min(...runs.map((r) => r.heapGrowthMB)),
  domChurnPerFrame: runs[0].domChurnPerFrame,
};

if (args.update) {
  if (!indexMatchesHead()) {
    console.error('BENCH GATE: refusing --update. index.html differs from HEAD, so the measurement cannot be attributed to a commit. Commit the change first.');
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
  const record = {
    generatedAt: new Date().toISOString(),
    // Provenance: the commit whose index.html was measured, so a budget can
    // always be traced back to the exact code it describes.
    commit: sourceCommit(),
    indexHtmlSha256: require('crypto').createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'index.html'))).digest('hex'),
    config: GATE_CONFIG,
    domChurnSeed: DETERMINISTIC_PROBE_SEED,
    node: process.version,
    repetitions: args.repeat,
    note: 'Lower is better for every metric listed here.',
    bootMs: measured.bootMs,
    menu: measured.menu,
    combat: measured.combat,
    cycles: measured.cycles,
    heapGrowthMB: measured.heapGrowthMB,
    domChurnPerFrame: measured.domChurnPerFrame,
  };
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(record, null, 2) + '\n');
  console.log(`\nbaseline written to ${path.relative(ROOT, BASELINE_PATH)}`);
}

if (!fs.existsSync(BASELINE_PATH)) {
  console.error(`\nFAIL missing baseline: ${path.relative(ROOT, BASELINE_PATH)}`);
  process.exit(1);
}
const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
const rows = compare(measured, baseline);

let failures = 0;
if (domChurnStable) console.log('  ok   DOM-churn counts are identical across measurement runs');
else { failures++; console.error('  FAIL DOM-churn counts differ across measurement runs'); }
if (baseline.domChurnSeed !== DETERMINISTIC_PROBE_SEED) {
  failures++;
  console.error(`  FAIL DOM-churn seed ${baseline.domChurnSeed} does not match probe seed ${DETERMINISTIC_PROBE_SEED}; re-freeze the baseline`);
}
const w = 28;
console.log(`\n  ${'metric'.padEnd(w)} ${'measured'.padStart(12)} ${'budget'.padStart(12)}`);
for (const r of rows) {
  const value = Number.isFinite(r.value) ? r.value.toFixed(2) : 'n/a';
  const limit = Number.isFinite(r.limit) ? r.limit.toFixed(2) : 'n/a';
  if (!r.ok) { failures++; console.error(`  FAIL ${r.name.padEnd(w)} ${value.padStart(12)} ${limit.padStart(12)}`); }
  else console.log(`  ok   ${r.name.padEnd(w)} ${value.padStart(12)} ${limit.padStart(12)}`);
}

// ---------------------------------------------------------------------------
// Improvement proof: compare against the frozen pre-change build.
// ---------------------------------------------------------------------------
if (fs.existsSync(PR4_BASELINE_PATH)) {
  const pr4 = JSON.parse(fs.readFileSync(PR4_BASELINE_PATH, 'utf8')).metrics;
  console.log('\nImprovement vs pre-change baseline (' + pr4.domOpsPerFrame.toFixed(2) + ' DOM ops/frame):');
  for (const [key, spec] of Object.entries(MIN_IMPROVEMENT)) {
    const field = spec[0];
    const required = spec[1];
    const before = pr4[key];
    const after = measured.domChurnPerFrame[field];
    if (!Number.isFinite(before) || !Number.isFinite(after)) { failures++; console.error(`  FAIL ${key}: unmeasurable`); continue; }
    const reduction = before > 0 ? (before - after) / before : 0;
    const line = `${(reduction * 100).toFixed(1)}% fewer (${before.toFixed(2)} -> ${after.toFixed(2)})`;
    if (reduction < required) { failures++; console.error(`  FAIL ${key}: ${line}, requires >= ${(required * 100).toFixed(0)}%`); }
    else console.log(`  ok   ${key}: ${line}`);
  }
  // Wall-clock improvement is reported but only *failed* if it regressed.
  const combatBefore = pr4.combatMeanMs;
  const combatAfter = measured.combat.mean;
  console.log(`  info combat mean: ${combatBefore.toFixed(3)} -> ${combatAfter.toFixed(3)} ms (${((combatAfter / combatBefore - 1) * 100).toFixed(1)}%)`);
  if (combatAfter > combatBefore * 1.5) { failures++; console.error('  FAIL combat mean regressed > 50% vs pre-change baseline'); }
}

console.log(`\n${failures === 0 ? 'BENCH GATE OK' : `BENCH GATE FAILED — ${failures} metric(s) over budget`}`);
process.exit(failures ? 1 : 0);
