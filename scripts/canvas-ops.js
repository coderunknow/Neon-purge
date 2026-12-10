#!/usr/bin/env node
/**
 * NEON PURGE — per-frame CANVAS operation budget.
 *
 * WHY. The game's remaining render cost is invisible to a jsdom benchmark:
 * jsdom never rasterises, so a frame that issues 490 canvas operations costs
 * the same wall-clock time as one that issues 40. In a real browser those two
 * are not remotely the same — path building, gradient creation, shadowBlur and
 * text drawing are the dominant per-frame expenses on a 2D canvas.
 *
 * This script measures the OPERATIONS instead of the time (scripts/lib/harness.js
 * installs the counting proxy; scripts/lib/measure.js drives the frames). The
 * numbers are exact and deterministic, so unlike the timing metrics in
 * scripts/bench.js they need no repetitions and no noise floor: a regression is
 * a regression.
 *
 * Usage:
 *   node scripts/canvas-ops.js                # gate against benchmarks/canvas-baseline.json
 *   node scripts/canvas-ops.js --print        # measure and report, never fail
 *   node scripts/canvas-ops.js --update       # rewrite the committed baseline (must be HEAD-clean)
 *   node scripts/canvas-ops.js --target f.html --json out.json
 *
 * Run: npm run test:canvas
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(ROOT, 'benchmarks', 'canvas-baseline.json');
const { loadBundle } = require('./lib/harness');
const { measureCanvasOps } = require('./lib/measure');

// Measurement config. Kept small so the check costs ~2 s, and identical for the
// gate and --update so a recorded baseline is always comparable.
const CONFIG = { menuFrames: 120, combatFrames: 180, warmupFrames: 60, rampFrames: 420, stepMs: 16, mode: 'classic', difficulty: 'hard' };

// The buckets that matter for browser raster cost. The budget is expressed as a
// ceiling per frame on the SUM over all canvases.
const KEYS = ['path', 'draw', 'text', 'state', 'transform', 'gradient', 'style', 'shadowOn', 'blit', 'total'];

function parseArgs(argv) {
  const args = { update: false, print: false, json: null, target: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--update') args.update = true;
    else if (a === '--print') args.print = true;
    else if (a === '--json') args.json = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
    else if (!a.startsWith('-')) args.target = a;
  }
  return args;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : 'unknown';
}

/** Flatten {menu,combat} totals into one comparable metrics object. */
function flatten(result) {
  const out = {};
  for (const phase of ['menu', 'combat']) {
    for (const k of KEYS) out[`${phase}.${k}`] = Math.round(result[phase].total[k] * 1000) / 1000;
    out[`${phase}.canvasAllocs`] = Math.round(result[phase].total.__allocs * 1000) / 1000;
  }
  out['combat.enemies'] = (result.combat.counts && result.combat.counts.enemies) || 0;
  out['combat.bullets'] = (result.combat.counts && result.combat.counts.bullets) || 0;
  out['combat.state'] = result.combat.byCanvas.__state;
  return out;
}

function recordOf(target, metrics) {
  return {
    generatedAt: new Date().toISOString(),
    commit: git(['rev-parse', 'HEAD']),
    target: path.relative(ROOT, target),
    sha256: sha256(target),
    config: CONFIG,
    metrics,
    // Per-canvas detail for diagnosis; not gated (the totals are).
    detail: { menu: lastDetail.menu, combat: lastDetail.combat },
  };
}

let lastDetail = { menu: null, combat: null };

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 23).map((l) => l.replace(/^\/\* ?|^ *\* ?| \*\/$/, '')).join('\n'));
    return 0;
  }
  const target = path.resolve(args.target || path.join(ROOT, 'index.html'));
  if (!fs.existsSync(target)) { console.error('target not found: ' + target); return 1; }

  const result = measureCanvasOps(loadBundle(target), CONFIG);
  lastDetail = { menu: result.menu.byCanvas, combat: result.combat.byCanvas };
  const metrics = flatten(result);

  console.log('NEON PURGE canvas operations per frame (exact counters, no timing noise)');
  console.log(`  target: ${path.relative(ROOT, target)}  sha256 ${metrics ? sha256(target).slice(0, 12) : ''}…`);
  console.log(`  combat census: ${metrics['combat.enemies']} enemies, ${metrics['combat.bullets']} bullets (state=${metrics['combat.state']})`);
  for (const phase of ['menu', 'combat']) {
    console.log(`\n  ${phase}:`);
    const byCanvas = result[phase].byCanvas;
    const labels = Object.keys(byCanvas).filter((k) => !k.startsWith('__') && byCanvas[k].total > 0);
    labels.sort((a, b) => byCanvas[b].total - byCanvas[a].total);
    const head = ['canvas', ...KEYS].map((c) => c.padStart(9)).join('');
    console.log('    ' + head);
    const f = phase === 'menu' ? CONFIG.menuFrames : CONFIG.combatFrames;
    // byCanvas holds RAW counts for the window; result[phase].total is per-frame.
    const rowRaw = (label, t) => console.log('    ' + String(label).padEnd(17) + KEYS.map((k) => ((t[k] || 0) / f).toFixed(2).padStart(9)).join(''));
    const rowPer = (label, t) => console.log('    ' + String(label).padEnd(17) + KEYS.map((k) => (t[k] || 0).toFixed(2).padStart(9)).join(''));
    for (const label of labels) rowRaw(label, byCanvas[label]);
    rowPer('TOTAL', result[phase].total);
  }

  if (args.json) {
    fs.writeFileSync(path.resolve(args.json), JSON.stringify(recordOf(target, metrics), null, 2) + '\n');
    console.log('\nwrote ' + args.json);
  }

  if (args.update) {
    if (git(['rev-parse', 'HEAD:index.html']) !== git(['hash-object', 'index.html'])) {
      console.error('\n--update refused: working-tree index.html differs from HEAD; commit first so the record is attributable.');
      return 1;
    }
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(recordOf(target, metrics), null, 2) + '\n');
    console.log(`\nwrote ${path.relative(ROOT, BASELINE_PATH)} at commit ${metrics ? git(['rev-parse', 'HEAD']).slice(0, 7) : ''}`);
    return 0;
  }

  if (args.print || !fs.existsSync(BASELINE_PATH)) {
    if (!fs.existsSync(BASELINE_PATH)) console.log('\n(no committed baseline — skipping gate)');
    return 0;
  }

  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  // 5 % headroom: the counters are exact, but entity counts in the sampled
  // window can shift slightly with timing-dependent spawns on a loaded runner.
  const SLACK = 1.05;
  let failures = 0;
  console.log('\n  budget vs ' + path.relative(ROOT, BASELINE_PATH) + ` (commit ${(baseline.commit || '').slice(0, 7)}):`);
  for (const [key, limit] of Object.entries(baseline.metrics || {})) {
    if (key.endsWith('.state') || key.endsWith('.enemies') || key.endsWith('.bullets')) continue;
    const value = metrics[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) { console.log(`    FAIL ${key}: not measured`); failures++; continue; }
    if (typeof limit !== 'number' || !Number.isFinite(limit)) continue;
    const ceiling = limit === 0 ? 0 : limit * SLACK;
    if (value > ceiling) { console.log(`    FAIL ${key} = ${value} exceeds ${ceiling.toFixed(2)} (baseline ${limit})`); failures++; }
    else console.log(`    ok   ${key} = ${value}${limit ? ` (${(100 * value / limit - 100).toFixed(1)}% vs baseline ${limit})` : ''}`);
  }
  console.log(failures ? `\nCANVAS-OP BUDGET FAILED — ${failures} issue(s)` : '\nCANVAS-OP BUDGET OK');
  return failures ? 1 : 0;
}

process.exit(main());
