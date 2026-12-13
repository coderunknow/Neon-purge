// NEON PURGE — reproducible A/B benchmark runner.
//
//   node scripts/bench.js --target <index.html> [--repeat N] [--json out.json]
//   node scripts/bench.js --ab <baseline.html> <candidate.html> [--repeat N] [--baseline-commit SHA] [--commit SHA]
//
// Design decisions (all in service of reproducibility):
//   * Each repetition runs in a FRESH child process — no cross-run JIT heap,
//     no GC carry-over, no rAF queue reuse.
//   * The reported value per metric is the MEDIAN across repetitions, which is
//     robust to a single slow pass on a shared CI box.
//   * The child process always exits explicitly: the game loop re-arms rAF, so
//     an un-terminated run would hang (the previous script had to be killed by
//     timeout and its output was therefore never a reliable record).
//   * Deterministic counters (DOM churn) are reported next to timings because
//     they have no measurement noise at all.
//
// HONEST SCOPE: jsdom headless proxy for logic + DOM-API cost. NOT browser FPS,
// GPU time, paint cost, or input latency. See docs/TESTING.md.

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const { loadBundle } = require('./lib/harness');
const { measure, measureDomChurn, DETERMINISTIC_PROBE_SEED, stats } = require('./lib/measure');

const IS_CHILD = process.env.NP_BENCH_CHILD === '1';

function parseArgs(argv) {
  const args = { repeat: 3, target: null, json: null, ab: null, baselineCommit: null, seed: NaN, domChurn: true, menuFrames: 300, combatFrames: 600, cycles: 15 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = (allowNegative = false) => {
      const value = argv[i + 1];
      if (!value || (value.startsWith('-') && (!allowNegative || !Number.isFinite(Number(value))))) throw new Error(`${a} requires a value`);
      i++;
      return value;
    };
    const positiveInteger = (value) => {
      const number = Number(value);
      if (!Number.isSafeInteger(number) || number <= 0) throw new Error(`${a} requires a positive integer`);
      return number;
    };
    if (a === '--repeat') args.repeat = positiveInteger(next(true));
    else if (a === '--target') args.target = next();
    else if (a === '--json') args.json = next();
    else if (a === '--ab') {
      if (args.ab) throw new Error('--ab may be specified only once');
      args.ab = [next(), next()];
    }
    else if (a === '--commit') args.commit = next();
    else if (a === '--baseline-commit') args.baselineCommit = next();
    else if (a === '--seed') {
      args.seed = Number(next(true));
      if (!Number.isSafeInteger(args.seed)) throw new Error(`${a} requires a safe integer`);
    }
    else if (a === '--no-dom-churn') args.domChurn = false;
    else if (a === '--menu-frames') args.menuFrames = positiveInteger(next(true));
    else if (a === '--combat-frames') args.combatFrames = positiveInteger(next(true));
    else if (a === '--cycles') args.cycles = positiveInteger(next(true));
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--child-measure') next();
    else if (!a.startsWith('-') && !args.target) args.target = a;
    else throw new Error(`unknown option or unexpected argument: ${a}`);
  }
  if (args.ab && args.target) throw new Error('--ab cannot be combined with --target');
  if (args.baselineCommit && !args.ab) throw new Error('--baseline-commit requires --ab');
  return args;
}

function parseArgsOrExit(argv) {
  try { return parseArgs(argv); }
  catch (error) {
    console.error('BENCH FAILED:', error.message);
    process.exit(2);
  }
}

function median(values) {
  const s = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Reduce one target's per-repetition child results. */
function reduceRuns(runs) {
  const pick = (fn) => median(runs.map(fn));
  const best = (fn) => {
    const values = runs.map(fn).filter(Number.isFinite);
    return values.length ? Math.min(...values) : null;
  };
  const reduced = {
    runs: runs.length,
    bootMs: pick((r) => r.bootMs),
    menu: { mean: pick((r) => r.menu.mean), med: pick((r) => r.menu.med), p95: pick((r) => r.menu.p95), p99: pick((r) => r.menu.p99), max: pick((r) => r.menu.max), n: runs[0].menu.n },
    combat: { mean: pick((r) => r.combat.mean), med: pick((r) => r.combat.med), p95: pick((r) => r.combat.p95), p99: pick((r) => r.combat.p99), max: pick((r) => r.combat.max), n: runs[0].combat.n },
    cycles: { mean: pick((r) => r.cycles.mean), med: pick((r) => r.cycles.med), max: pick((r) => r.cycles.max) },
    death: runs[0].death ? { mean: pick((r) => (r.death ? r.death.mean : NaN)), med: pick((r) => (r.death ? r.death.med : NaN)), max: pick((r) => (r.death ? r.death.max : NaN)) } : null,
    heapGrowthMB: pick((r) => r.heapGrowthMB),
    heapUsedMB: pick((r) => r.heapUsedMB),
    rssMB: pick((r) => r.rssMB),
    combatOver16: pick((r) => r.combatOver16 || 0),
    state: runs[0].combatState,
  };
  // "Best" = minimum across repetitions, the value the brief asks for on
  // lower-is-better metrics. It is reported next to the median, never instead.
  reduced.best = {
    bootMs: best((r) => r.bootMs),
    menuMean: best((r) => r.menu.mean), menuMedian: best((r) => r.menu.med),
    menuP95: best((r) => r.menu.p95), menuP99: best((r) => r.menu.p99), menuMax: best((r) => r.menu.max),
    combatMean: best((r) => r.combat.mean), combatMedian: best((r) => r.combat.med),
    combatP95: best((r) => r.combat.p95), combatP99: best((r) => r.combat.p99), combatMax: best((r) => r.combat.max),
    cyclesMean: best((r) => r.cycles.mean), cyclesMedian: best((r) => r.cycles.med), cyclesMax: best((r) => r.cycles.max),
    deathMean: best((r) => r.death && r.death.mean), deathMedian: best((r) => r.death && r.death.med), deathMax: best((r) => r.death && r.death.max),
    heapGrowthMB: best((r) => r.heapGrowthMB), heapUsedMB: best((r) => r.heapUsedMB), rssMB: best((r) => r.rssMB),
    combatOver16: best((r) => r.combatOver16 || 0),
  };
  if (runs[0].counts) reduced.counts = runs[0].counts;
  // Per-repetition values, so the record supports a paired sign test (and a re-analysis
  // with any statistic) long after the run. Aggregates alone could not: a median of
  // medians hides whether EVERY rep moved in the same direction, which is the only
  // reading that survives this machine's noise floor.
  reduced.perRun = runs.map((r) => ({
    bootMs: r.bootMs,
    menuMean: r.menu.mean, menuMedian: r.menu.med, menuP95: r.menu.p95, menuP99: r.menu.p99, menuMax: r.menu.max,
    combatMean: r.combat.mean, combatMedian: r.combat.med, combatP95: r.combat.p95, combatP99: r.combat.p99, combatMax: r.combat.max,
    cyclesMean: r.cycles.mean, cyclesMedian: r.cycles.med, cyclesMax: r.cycles.max,
    deathMean: r.death ? r.death.mean : null, deathMedian: r.death ? r.death.med : null, deathMax: r.death ? r.death.max : null,
    heapGrowthMB: r.heapGrowthMB, heapUsedMB: r.heapUsedMB, rssMB: r.rssMB,
    combatOver16: r.combatOver16 || 0,
  }));
  reduced.spread = {
    combatMeanMin: Math.min(...runs.map((r) => r.combat.mean)),
    combatMeanMax: Math.max(...runs.map((r) => r.combat.mean)),
    menuMeanMin: Math.min(...runs.map((r) => r.menu.mean)),
    menuMeanMax: Math.max(...runs.map((r) => r.menu.mean)),
  };
  return reduced;
}

/** One isolated child measurement; throws on any failure (never silently partial). */
function runChild(htmlPath, opts) {
  const child = spawnSync(
    process.execPath,
    [__filename, '--child-measure', htmlPath, '--menu-frames', String(opts.menuFrames),
      '--combat-frames', String(opts.combatFrames), '--cycles', String(opts.cycles),
      ...(Number.isFinite(opts.seed) ? ['--seed', String(opts.seed)] : [])],
    { encoding: 'utf8', env: Object.assign({}, process.env, { NP_BENCH_CHILD: '1' }), timeout: 600000, maxBuffer: 32 * 1024 * 1024 }
  );
  if (child.status !== 0) {
    throw new Error(`measurement of ${htmlPath} failed (exit ${child.status})\n${child.stderr || ''}${child.stdout || ''}`);
  }
  const line = (child.stdout || '').trim().split('\n').filter(Boolean).pop();
  try { return JSON.parse(line); } catch (e) { throw new Error('unparsable child output: ' + line); }
}

/**
 * Measure several targets with alternating AB/BA pair order. Running all of
 * A then all of B lets thermal/background drift land on one side only; balanced
 * interleaving makes each arm occupy first position equally often.
 * Each repetition is a fresh child process (no JIT/GC/rAF carry-over).
 */
function interleavedOrder(targetCount, repetitionIndex) {
  const order = Array.from({ length: targetCount }, (_, i) => i);
  if (targetCount === 2 && repetitionIndex % 2 === 1) order.reverse();
  return order;
}

function runInterleaved(paths, opts, repeat) {
  const perTarget = paths.map(() => []);
  for (let i = 0; i < repeat; i++) {
    // Balance first/second position effects: AB, BA, AB, BA… rather than always
    // running the baseline first. Preserve per-arm arrays in canonical order so
    // paired statistics still match repetition i across both targets.
    for (const t of interleavedOrder(paths.length, i)) {
      const p = paths[t];
      process.stdout.write(`  rep ${i + 1}/${repeat} ${path.basename(path.dirname(p)) || p}\n`);
      perTarget[t].push(runChild(p, opts));
    }
  }
  return perTarget.map(reduceRuns);
}

// Percent change with a DIRECTION that is always true.
//
// The old form divided by `before`, which is wrong for metrics that can go negative:
// heap growth per cycle is negative whenever the GC reclaims more than the run
// allocates, and -3.91 MB is BETTER than -2.95 MB, yet dividing by a negative
// baseline printed "+32.7 % (worse)" — a sign inversion in the headline table.
// Dividing by |before| keeps the percentage's sign equal to the actual direction of
// the change, and the verdict is taken from the absolute delta, never the ratio.
// For a negative baseline the magnitude is still only a rough scale (the reference
// point is zero growth), so the table also prints the absolute delta for those rows.
function pct(before, after, lowerIsBetter) {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return 'n/a';
  const d = after - before;
  if (before === 0) return d === 0 ? '0.0%' : 'n/a (baseline 0)';
  const ratio = (d / Math.abs(before)) * 100;
  const good = lowerIsBetter ? d < 0 : d > 0;
  const sign = ratio > 0 ? '+' : '';
  const verdict = d === 0 ? '' : good ? ' (better)' : ' (worse)';
  const abs = before < 0 || after < 0 ? ` (${d >= 0 ? '+' : ''}${d.toFixed(2)} MB)` : '';
  return `${sign}${ratio.toFixed(1)}%${abs}${verdict}`;
}

function fmt(n, d) { return Number.isFinite(n) ? n.toFixed(d === undefined ? 3 : d) : 'n/a'; }

function section(title, res) {
  console.log(`\n== ${title} ==`);
  console.log(`  repetitions: ${res.runs} (median reported)`);
  console.log(`  boot: ${fmt(res.bootMs, 2)} ms`);
  console.log(`  menu   mean ${fmt(res.menu.mean)} ms  median ${fmt(res.menu.med)} ms  p95 ${fmt(res.menu.p95)}  p99 ${fmt(res.menu.p99)}  max ${fmt(res.menu.max)}  (n=${res.menu.n})`);
  console.log(`  combat mean ${fmt(res.combat.mean)} ms  median ${fmt(res.combat.med)} ms  p95 ${fmt(res.combat.p95)}  p99 ${fmt(res.combat.p99)}  max ${fmt(res.combat.max)}  (n=${res.combat.n})`);
  console.log(`  cycles mean ${fmt(res.cycles.mean)} ms  median ${fmt(res.cycles.med)}  max ${fmt(res.cycles.max)}`);
  console.log(`  combat frames > 16.67 ms: ${res.combatOver16}`);
  if (res.death) console.log(`  death  mean ${fmt(res.death.mean)} ms  median ${fmt(res.death.med)}  max ${fmt(res.death.max)}`);
  console.log(`  heap growth/cycles ${fmt(res.heapGrowthMB, 2)} MB   heap ${fmt(res.heapUsedMB, 2)} MB   rss ${fmt(res.rssMB, 2)} MB`);
  console.log(`  combat run spread: mean ${fmt(res.spread.combatMeanMin)} … ${fmt(res.spread.combatMeanMax)} ms`);
}

// ---------------------------------------------------------------------------
// Child mode: perform one measurement, print JSON on the last line, exit.
// The explicit exit(0) is what makes the benchmark terminate.
// ---------------------------------------------------------------------------
if (IS_CHILD) {
  const argv = process.argv;
  const idx = argv.indexOf('--child-measure');
  const target = argv[idx + 1];
  const args = parseArgsOrExit(argv);
  const bundle = loadBundle(target);
  // Only a FINITE seed is forwarded. args.seed defaults to NaN, and NaN is typeof
  // 'number', so passing it through overrode DEFAULTS.seed and reached the harness as
  // window.__npSeedRandom = NaN — where (NaN >>> 0) || 1 silently installed seed 1.
  // Every run without --seed was therefore deterministically seeded while its report
  // recorded seed: null. Found in review; check 71 pins it.
  const result = measure(bundle, Object.assign({
    menuFrames: args.menuFrames,
    combatFrames: args.combatFrames,
    cycles: args.cycles,
  }, Number.isFinite(args.seed) ? { seed: args.seed } : null));
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Parent mode
// ---------------------------------------------------------------------------
const args = parseArgsOrExit(process.argv);
if (args.help) {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

const REPO_ROOT = path.resolve(__dirname, '..');

/** Resolve provenance only when the measured bytes match the named commit's bundle. */
function sourceCommit(explicit, targetPath, optionName = '--commit') {
  const file = path.resolve(targetPath);
  const fileHash = require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const revision = explicit || (file === path.join(REPO_ROOT, 'index.html') ? 'HEAD' : null);
  if (!revision) return null;
  const resolved = spawnSync('git', ['rev-parse', '--verify', `${revision}^{commit}`], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (resolved.status !== 0) {
    if (explicit) throw new Error(`cannot resolve ${optionName} ${explicit}`);
    return null;
  }
  const commit = resolved.stdout.trim();
  const blob = spawnSync('git', ['show', `${commit}:index.html`], { cwd: REPO_ROOT, encoding: null });
  if (blob.status !== 0) {
    if (explicit) throw new Error(`cannot resolve ${optionName} ${explicit}:index.html`);
    return null;
  }
  const expectedHash = require('crypto').createHash('sha256').update(blob.stdout).digest('hex');
  if (fileHash !== expectedHash) {
    if (explicit) throw new Error(`${optionName} ${explicit} does not match measured bundle ${file}`);
    return null;
  }
  return commit;
}

function describeEnvironment() {
  const os = require('os');
  const cpus = os.cpus();
  return {
    node: process.version,
    cpu: cpus.length ? cpus[0].model.trim() : 'unknown',
    cores: cpus.length,
    ramGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    platform: `${os.type()} ${os.release()}`,
  };
}

function makeComparisonRows(a, b) {
  const rows = [
    ['boot (ms)', a.bootMs, b.bootMs, a.best.bootMs, b.best.bootMs, 2],
    ['menu mean (ms)', a.menu.mean, b.menu.mean, a.best.menuMean, b.best.menuMean, 3],
    ['menu median (ms)', a.menu.med, b.menu.med, a.best.menuMedian, b.best.menuMedian, 3],
    ['menu p95 (ms)', a.menu.p95, b.menu.p95, a.best.menuP95, b.best.menuP95, 3],
    ['menu p99 (ms)', a.menu.p99, b.menu.p99, a.best.menuP99, b.best.menuP99, 3],
    ['menu max (ms)', a.menu.max, b.menu.max, a.best.menuMax, b.best.menuMax, 3],
    ['combat mean (ms)', a.combat.mean, b.combat.mean, a.best.combatMean, b.best.combatMean, 3],
    ['combat median (ms)', a.combat.med, b.combat.med, a.best.combatMedian, b.best.combatMedian, 3],
    ['combat p95 (ms)', a.combat.p95, b.combat.p95, a.best.combatP95, b.best.combatP95, 3],
    ['combat p99 (ms)', a.combat.p99, b.combat.p99, a.best.combatP99, b.best.combatP99, 3],
    ['combat max (ms)', a.combat.max, b.combat.max, a.best.combatMax, b.best.combatMax, 3],
    ['cycle mean (ms)', a.cycles.mean, b.cycles.mean, a.best.cyclesMean, b.best.cyclesMean, 3],
    ['cycle median (ms)', a.cycles.med, b.cycles.med, a.best.cyclesMedian, b.best.cyclesMedian, 3],
    ['cycle max (ms)', a.cycles.max, b.cycles.max, a.best.cyclesMax, b.best.cyclesMax, 3],
    ['death mean (ms)', a.death ? a.death.mean : NaN, b.death ? b.death.mean : NaN, a.best.deathMean, b.best.deathMean, 3],
    ['death median (ms)', a.death ? a.death.med : NaN, b.death ? b.death.med : NaN, a.best.deathMedian, b.best.deathMedian, 3],
    ['death max (ms)', a.death ? a.death.max : NaN, b.death ? b.death.max : NaN, a.best.deathMax, b.best.deathMax, 3],
    ['heap growth (MB)', a.heapGrowthMB, b.heapGrowthMB, a.best.heapGrowthMB, b.best.heapGrowthMB, 2],
    ['heap used (MB)', a.heapUsedMB, b.heapUsedMB, a.best.heapUsedMB, b.best.heapUsedMB, 2],
    ['RSS (MB)', a.rssMB, b.rssMB, a.best.rssMB, b.best.rssMB, 2],
    ['combat >16.67ms frames', a.combatOver16, b.combatOver16, a.best.combatOver16, b.best.combatOver16, 0],
  ];
  if (a.domChurnPerFrame && b.domChurnPerFrame) {
    for (const [key, label] of [['total','DOM ops/frame (exact)'],['querySelector','  · querySelector/frame'],['querySelectorAll','  · querySelectorAll/frame'],['classList','  · classList ops/frame'],['styleWrites','  · style/text writes/frame'],['getElementById','  · getElementById/frame'],['attributes','  · attribute ops/frame']]) {
      rows.push([label, a.domChurnPerFrame[key], b.domChurnPerFrame[key], a.best.domChurnPerFrame[key], b.best.domChurnPerFrame[key], 2]);
    }
  }
  return rows;
}

async function main() {
  const targets = args.ab ? args.ab : [args.target || path.resolve(__dirname, '..', 'index.html')];
  const labels = args.ab ? ['baseline', 'candidate'] : ['target'];
  const abs = targets.map((t) => {
    const p = path.resolve(t);
    if (!fs.existsSync(p)) throw new Error('target not found: ' + p);
    return p;
  });
  const config = { repeat: args.repeat, armOrder: args.ab ? 'AB/BA alternating' : 'single target', menuFrames: args.menuFrames, combatFrames: args.combatFrames, cycles: args.cycles, stepMs: 16, warmupFrames: 60, mode: 'classic', difficulty: 'hard', seed: Number.isFinite(args.seed) ? args.seed : null, domChurnSeed: args.domChurn ? DETERMINISTIC_PROBE_SEED : null };
  const candidateCommit = sourceCommit(args.commit, abs[args.ab ? 1 : 0]);
  const baselineCommit = args.ab ? sourceCommit(args.baselineCommit, abs[0], '--baseline-commit') : null;
  const report = {
    provenanceSchema: 2,
    generatedAt: new Date().toISOString(),
    commit: candidateCommit,
    candidateCommit: args.ab ? candidateCommit : null,
    baselineCommit,
    config,
    environment: describeEnvironment(),
    repeat: args.repeat,
    results: {},
  };

  const measured = runInterleaved(abs, args, args.repeat);
  measured.forEach((res, i) => {
    const label = labels[i];
    res.path = abs[i];
    res.sha256 = require('crypto').createHash('sha256').update(fs.readFileSync(abs[i])).digest('hex');
    report.results[label] = res;
  });
  if (args.domChurn) {
    // Deterministic counters: one pass per target (no timing noise to repeat away).
    abs.forEach((p, i) => {
      const result = report.results[labels[i]];
      result.domChurnPerFrame = measureDomChurn(loadBundle(p), {}).perFrame;
      result.best.domChurnPerFrame = result.domChurnPerFrame;
    });
  }
  for (const label of labels) {
    const res = report.results[label];
    section(`${label}: ${path.relative(process.cwd(), res.path) || res.path}`, res);
    if (res.domChurnPerFrame) {
      const c = res.domChurnPerFrame;
      console.log(`  DOM ops/frame: getElementById ${fmt(c.getElementById, 2)}  querySelector ${fmt(c.querySelector, 2)}  querySelectorAll ${fmt(c.querySelectorAll, 2)}  classList ${fmt(c.classList, 2)}  attributes ${fmt(c.attributes, 2)}  style/text writes ${fmt(c.styleWrites, 2)}  TOTAL ${fmt(c.total, 2)}`);
    }
  }

  if (args.ab) {
    const a = report.results.baseline;
    const b = report.results.candidate;
    console.log(`\n== A/B comparison (balanced AB/BA, ${args.repeat} pairs; median | best-of-run) ==`);
    console.log(`  baseline commit ${report.baselineCommit || 'UNSPECIFIED (use --baseline-commit)'} sha256 ${a.sha256}   candidate commit ${report.candidateCommit || 'UNSPECIFIED (use --commit for external files)'} sha256 ${b.sha256}`);
    const rows = makeComparisonRows(a, b);
    const w = 28;
    console.log(`  ${'metric'.padEnd(w)} ${'baseline'.padStart(10)} ${'candidate'.padStart(10)} ${'Δ median'.padStart(12)} ${'base best'.padStart(10)} ${'cand best'.padStart(10)} ${'Δ best'.padStart(12)}`);
    for (const [name, av, bv, ab, bb, d] of rows) {
      console.log(`  ${name.padEnd(w)} ${fmt(av, d).padStart(10)} ${fmt(bv, d).padStart(10)} ${pct(av, bv, true).padStart(12)} ${fmt(ab, d).padStart(10)} ${fmt(bb, d).padStart(10)} ${pct(ab, bb, true).padStart(12)}`);
    }
    report.comparison = Object.fromEntries(rows.map(([name, av, bv, ab, bb]) => [name.trim(), { baseline: av, candidate: bv, baselineBest: ab, candidateBest: bb }]));
  }

  if (args.json) {
    fs.mkdirSync(path.dirname(path.resolve(args.json)), { recursive: true });
    fs.writeFileSync(path.resolve(args.json), JSON.stringify(report, null, 2) + '\n');
    console.log('\nwrote ' + args.json);
  }
  process.exit(0);
}

if (require.main === module) {
  main().catch((e) => { console.error('BENCH FAILED:', e.stack || e); process.exit(1); });
}

module.exports = { pct, median, reduceRuns, makeComparisonRows, parseArgs, sourceCommit, interleavedOrder };
