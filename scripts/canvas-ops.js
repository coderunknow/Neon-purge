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
 *   node scripts/canvas-ops.js --update       # RE-POINTS the CI budget at HEAD (must be HEAD-clean)
 *                                             #   Careful: canvas-baseline.json IS the gate, so --update
 *                                             #   makes "no regression" mean "no change since this commit".
 *                                             #   The branch-vs-43246bf comparison belongs in
 *                                             #   benchmarks/canvas-candidate.json via --target/--json.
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
let cfgForRun = null;
const CONFIG = { menuFrames: 120, combatFrames: 180, warmupFrames: 60, rampFrames: 900, stepMs: 1000/60, weather: 'rain', mode: 'classic', difficulty: 'hard' };

// The buckets that matter for browser raster cost. The budget is expressed as a
// ceiling per frame on the SUM over all canvases.
const KEYS = ['path', 'draw', 'text', 'state', 'transform', 'gradient', 'style', 'shadowOn', 'blit', 'total'];

function parseArgs(argv) {
  const args = { update: false, print: false, json: null, target: null, commit: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = (allowNegative = false) => {
      const value = argv[i + 1];
      if (!value || (value.startsWith('-') && (!allowNegative || !Number.isFinite(Number(value))))) throw new Error(`${a} requires a value`);
      i++;
      return value;
    };
    if (a === '--update') args.update = true;
    else if (a === '--print') args.print = true;
    else if (a === '--json') args.json = next();
    else if (a === '--commit') args.commit = next();
    else if (a === '--seed') {
      args.seed = Number(next(true));
      if (!Number.isSafeInteger(args.seed)) throw new Error('--seed requires a safe integer');
    } else if (a === '--help' || a === '-h') args.help = true;
    else if (!a.startsWith('-') && !args.target) args.target = a;
    else throw new Error(`unknown option or unexpected argument: ${a}`);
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
let args_commit = null;

function flatten(result) {
  const out = {};
  for (const phase of ['menu', 'combat']) {
    for (const k of KEYS) out[`${phase}.${k}`] = Math.round(result[phase].total[k] * 1000) / 1000;
    out[`${phase}.canvasAllocs`] = Math.round(result[phase].total.__allocs * 1000) / 1000;
  }
  out['combat.enemies'] = (result.combat.counts && result.combat.counts.enemies) || 0;
  out['combat.bullets'] = (result.combat.counts && result.combat.counts.bullets) || 0;
  // Must NOT be `combat.state`: KEYS already stores the save/restore op COUNT under
  // that name, and writing the game-state STRING over it silently disabled the state
  // budget (the gate skipped every '.state' key because the value was not a number).
  // CodeRabbit found this; check 71 pins it.
  out['combat.gameState'] = result.combat.byCanvas.__state;
  return out;
}

function recordOf(target, metrics, allocations) {
  // Provenance: an external --target is attributed to the commit the caller
  // names (git HEAD only describes the working tree's index.html).
  const isWorkingIndex = path.resolve(target) === path.join(ROOT, 'index.html');
  return {
    generatedAt: new Date().toISOString(),
    commit: args_commit || (isWorkingIndex ? git(['rev-parse', 'HEAD']) : 'unknown'),
    target: path.relative(ROOT, target),
    sha256: sha256(target),
    // The seed is what makes the counters reproducible, so it belongs in the
    // record: without it a stored baseline cannot be re-measured faithfully.
    // (DEFAULTS.seed in lib/measure.js is the value actually used when CONFIG
    // does not override it — reading cfg.seed alone once recorded `undefined`
    // for a run that was in fact seeded.)
    config: Object.assign({}, CONFIG, { seed: (cfgForRun && cfgForRun.seed !== undefined) ? cfgForRun.seed : 20261210 }),
    metrics,
    // Object allocations inside the measured pass, when the bundle exposes counters
    // (null against a commit that predates __npPoolStats, so an old baseline is never
    // silently compared with a new one).
    allocations: allocations || null,
    // Per-canvas detail for diagnosis; not gated (the totals are).
    detail: { menu: lastDetail.menu, combat: lastDetail.combat },
  };
}

let lastDetail = { menu: null, combat: null };

function main() {
  let args;
  try { args = parseArgs(process.argv); }
  catch (error) { console.error('CANVAS OPS:', error.message); return 2; }
  if (args.help) {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 23).map((l) => l.replace(/^\/\* ?|^ *\* ?| \*\/$/, '')).join('\n'));
    return 0;
  }
  const target = path.resolve(args.target || path.join(ROOT, 'index.html'));
  if (!fs.existsSync(target)) { console.error('target not found: ' + target); return 1; }

  args_commit = args.commit;
  const cfg = Object.assign({}, CONFIG);
  if (Number.isFinite(args.seed)) cfg.seed = args.seed;
  cfgForRun = cfg;
  const result = measureCanvasOps(loadBundle(target), cfg);
  lastDetail = { menu: result.menu.byCanvas, combat: result.combat.byCanvas };
  const metrics = flatten(result);

  console.log('NEON PURGE canvas operations per frame (exact counters, no timing noise)');
  console.log(`  target: ${path.relative(ROOT, target)}  sha256 ${metrics ? sha256(target).slice(0, 12) : ''}…`);
  console.log(`  combat census: ${metrics['combat.enemies']} enemies, ${metrics['combat.bullets']} bullets (game state=${metrics['combat.gameState']}, ${metrics['combat.state']} save/restore ops per frame)`);
  for (const phase of ['menu', 'combat']) {
    if (result.allocationsShown !== false && phase === 'combat') { /* printed below */ }
  console.log(`\n  ${phase}:`);
    const byCanvas = result[phase].byCanvas;
    const labels = Object.keys(byCanvas).filter((k) => !k.startsWith('__') && byCanvas[k].total > 0);
    labels.sort((a, b) => byCanvas[b].total - byCanvas[a].total);
    // padStart must exceed the longest key ('transform' = 9 chars) or the columns run
    // together, and the header needs the same 17-char label column the rows use.
    const head = ' '.repeat(4 + 17) + [...KEYS].map((c) => c.padStart(10)).join('');
    console.log('    ' + head);
    const f = phase === 'menu' ? CONFIG.menuFrames : CONFIG.combatFrames;
    // byCanvas holds RAW counts for the window; result[phase].total is per-frame.
    const rowRaw = (label, t) => console.log('    ' + String(label).padEnd(17) + KEYS.map((k) => ((t[k] || 0) / f).toFixed(2).padStart(10)).join(''));
    const rowPer = (label, t) => console.log('    ' + String(label).padEnd(17) + KEYS.map((k) => (t[k] || 0).toFixed(2).padStart(10)).join(''));
    for (const label of labels) rowRaw(label, byCanvas[label]);
    rowPer('TOTAL', result[phase].total);
  }

  if (args.json) {
    fs.writeFileSync(path.resolve(args.json), JSON.stringify(recordOf(target, metrics, result.poolStats), null, 2) + '\n');
    console.log('\nwrote ' + args.json);
  }

  if (result.poolStats) {
    const ps = result.poolStats;
    console.log('\n  object allocations during the measured pass (fresh = allocated, reused = taken from a pool):');
    for (const kind of ['bullets', 'particles', 'orbs', 'trails']) {
      const f = ps[kind + 'Fresh'], r = ps[kind + 'Reused'], t = f + r;
      console.log(`    ${kind.padEnd(10)} fresh ${String(f).padStart(6)}   reused ${String(r).padStart(6)}   reuse ${(t ? r / t * 100 : 0).toFixed(1)} %`);
    }
  } else {
    console.log('\n  object allocations: the target bundle has no __npPoolStats counters (predates the hook).');
  }

  if (args.update) {
    if (path.resolve(target) === path.join(ROOT, 'index.html') && git(['rev-parse', 'HEAD:index.html']) !== git(['hash-object', 'index.html'])) {
      console.error('\n--update refused: working-tree index.html differs from HEAD; commit first so the record is attributable.');
      return 1;
    }
    const record = recordOf(target, metrics, result.poolStats);
    try {
      const prev = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')).commit;
      // canvas-baseline.json IS the gate. Re-pointing it at a new commit changes what
      // "no regression" means, so say so out loud instead of doing it quietly.
      if (prev && prev !== record.commit) {
        console.log(`  NOTE: the gate reference moves ${String(prev).slice(0, 7)} -> ${String(record.commit).slice(0, 7)}; every budget is now relative to the new commit.`);
      }
    } catch (_) { /* no committed baseline yet */ }
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(record, null, 2) + '\n');
    console.log(`\nwrote ${path.relative(ROOT, BASELINE_PATH)} from ${path.relative(ROOT, target) || target} @ ${(args_commit || git(['rev-parse', 'HEAD'])).slice(0, 7)}`);
    return 0;
  }

  if (args.print || !fs.existsSync(BASELINE_PATH)) {
    if (!fs.existsSync(BASELINE_PATH)) console.log('\n(no committed baseline — skipping gate)');
    return 0;
  }

  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  // Per-key headroom. These counters are exact, so the margin is not measurement
  // noise — it is the small run-to-run drift of the sampled entity census, plus a
  // deliberate allowance for WHAT each bucket costs a browser:
  //   draw/text/shadowOn/gradient/style  — rasterisation and state flushes. A
  //       stroke(), fillText() or shadowBlur assignment is where the pixel work
  //       happens, so these get the tight ceiling (5 %).
  //   path                               — path construction (moveTo/lineTo/rect)
  //       is recorded, not painted, and is batched by the port's path cache.
  //       Batching draws by grouping geometry into fewer paths INCREASES path ops
  //       while cutting draw calls, which is exactly the trade this repo wants,
  //       so path is allowed to grow (3x).
  //   state/transform/dash/imageData     — cheap recorder bookkeeping (50 %).
  //   blit                               — one drawImage is cheap per pixel but
  //       still a rasterisation; 10 % (10 %).
  const SLACK = {
    draw: 1.05, text: 1.05, shadowOn: 1.05, gradient: 1.05, style: 1.05,
    total: 1.10, blit: 1.10, path: 3.0, state: 1.5, transform: 1.5, dash: 1.5,
    imageData: 1.5, canvasAllocs: 1.5,
  };
  let failures = 0;
  // A combat pass that is not actually in combat measures an idle scene.
  if (metrics['combat.gameState'] !== 'playing') {
    console.log('    FAIL combat pass measured state "' + metrics['combat.gameState'] + '" — expected "playing"');
    failures++;
  }
  console.log('\n  budget vs ' + path.relative(ROOT, BASELINE_PATH) + ` (commit ${(baseline.commit || '').slice(0, 7)}):`);
  for (const [key, limit] of Object.entries(baseline.metrics || {})) {
    // Census counts are informational (they are asserted equal across arms elsewhere);
    // '.state' is a real budget now that it holds a number again.
    // Informational fields, not budgets: the entity census (asserted equal across arms
    // by scripts/bench.js) and the phase string that says WHICH state was measured.
    if (key.endsWith('.enemies') || key.endsWith('.bullets') || key.endsWith('.gameState')) continue;
    const value = metrics[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) { console.log(`    FAIL ${key}: not measured`); failures++; continue; }
    if (typeof limit !== 'number' || !Number.isFinite(limit)) continue;
    const bucket = key.split('.')[1];
    const slack = SLACK[bucket] || 1.05;
    const ceiling = limit === 0 ? 0 : limit * slack;
    if (value > ceiling) { console.log(`    FAIL ${key} = ${value} exceeds ${ceiling.toFixed(2)} (baseline ${limit}, ${slack}x headroom)`); failures++; }
    else console.log(`    ok   ${key} = ${value}${limit ? ` (${(100 * value / limit - 100).toFixed(1)}% vs baseline ${limit})` : ''}`);
  }
  console.log(failures ? `\nCANVAS-OP BUDGET FAILED — ${failures} issue(s)` : '\nCANVAS-OP BUDGET OK');
  return failures ? 1 : 0;
}

if (require.main === module) process.exit(main());

// flatten/KEYS are exported so check 72 can assert the metric-name collision is gone.
// (SLACK lives inside the gate function, so it is not exported.)
module.exports = { flatten, KEYS };
