#!/usr/bin/env node
// Paired analysis for scripts/browser-bench.js live-mode JSON records.
// Negative differences mean the candidate improved (lower is better).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { normalizeDifference, signTestP } = require('./lib/paired-stats');

const METRICS = [
  ['menu rAF mean', 'menu.frameInterval.meanMs', 'ms'],
  ['menu rAF p95', 'menu.frameInterval.p95Ms', 'ms'],
  ['combat rAF mean', 'combat.frameInterval.meanMs', 'ms'],
  ['combat rAF p95', 'combat.frameInterval.p95Ms', 'ms'],
  ['combat rAF p99', 'combat.frameInterval.p99Ms', 'ms'],
  ['combat rAF >17 ms', 'combat.frameInterval.over17Pct', '%'],
  ['combat rAF >1000/30 ms', 'combat.frameInterval.over33_3Pct', '%'],
  ['combat callback p95', 'combat.callbackCpu.p95Ms', 'ms'],
  ['combat callback p99', 'combat.callbackCpu.p99Ms', 'ms'],
];

function median(values) {
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function quantile(values, q) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
}

function format(value, digits = 3) {
  const tolerance = 0.5 * (10 ** -digits);
  return (Math.abs(value) < tolerance ? 0 : value).toFixed(digits);
}

function random(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

function bootstrapMedianCI(differences, seed) {
  if (differences.length < 2) return null;
  const rng = random(seed);
  const medians = new Float64Array(10000);
  for (let draw = 0; draw < medians.length; draw++) {
    const sample = new Array(differences.length);
    for (let i = 0; i < sample.length; i++) sample[i] = differences[Math.floor(rng() * differences.length)];
    medians[draw] = median(sample);
  }
  return { low: quantile(Array.from(medians), 0.025), high: quantile(Array.from(medians), 0.975), iterations: medians.length };
}

function readPath(object, dottedPath) {
  return dottedPath.split('.').reduce((value, part) => value == null ? null : value[part], object);
}

function analyze(report) {
  if (!report || report.config?.mode !== 'live' || !report.results?.baseline?.runs || !report.results?.candidate?.runs) {
    throw new Error('expected a live-mode A/B report with baseline and candidate run arrays');
  }
  const baselineRuns = report.results.baseline.runs;
  const candidateRuns = report.results.candidate.runs;
  if (!baselineRuns.length) throw new Error('paired report contains no repetitions');
  if (baselineRuns.length !== candidateRuns.length) throw new Error('paired arms have different run counts');
  if (Number.isSafeInteger(report.config.repetitions) && report.config.repetitions !== baselineRuns.length) {
    throw new Error('configured repetition count does not match the paired run arrays');
  }
  const measurementNotes = [];
  if (report.measurement?.callbackCpuTimingIncludesAdaptiveQualitySnapshot === true) {
    measurementNotes.push(report.measurement.callbackCpuTimingNote || 'Archived callbackCpu samples include the benchmark-only adaptive-quality snapshot; do not compare them directly with corrected callback-only captures.');
  }
  const metrics = METRICS.map(([name, key, unit], index) => {
    const pairs = baselineRuns.map((baseline, pair) => {
      const baselineValue = readPath(baseline, key);
      const candidateValue = readPath(candidateRuns[pair], key);
      if (!Number.isFinite(baselineValue) || !Number.isFinite(candidateValue)) throw new Error(`non-finite pair for ${key} at ${pair + 1}`);
      return { pair: pair + 1, baseline: baselineValue, candidate: candidateValue, difference: candidateValue - baselineValue };
    });
    const differences = pairs.map((pair) => pair.difference);
    return {
      name,
      key,
      unit,
      pairs: pairs.length,
      baselineMedian: median(pairs.map((pair) => pair.baseline)),
      candidateMedian: median(pairs.map((pair) => pair.candidate)),
      medianPairedDifference: median(differences),
      bootstrap95CI: bootstrapMedianCI(differences, 20261210 + index),
      candidateWins: differences.filter((value) => normalizeDifference(value) < 0).length,
      ties: differences.filter((value) => normalizeDifference(value) === 0).length,
      twoSidedSignTestP: signTestP(differences),
      pairedValues: pairs,
    };
  });
  return {
    schema: 'neon-purge-browser-bench-stats-v1',
    reportGeneratedAt: report.generatedAt,
    mode: report.config.mode,
    baseline: { commit: report.results.baseline.sourceCommit, sha256: report.results.baseline.sha256 },
    candidate: { commit: report.results.candidate.sourceCommit, sha256: report.results.candidate.sha256 },
    config: report.config,
    measurementNotes,
    metrics,
  };
}

function main(argv) {
  let file = null, output = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) throw new Error('--json requires an output path');
      output = argv[++i];
    } else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('usage: node scripts/browser-bench-stats.js <live-ab-report.json> [--json out.json]');
      return 0;
    } else if (!argv[i].startsWith('-') && !file) file = argv[i];
    else throw new Error(`unknown option or unexpected argument: ${argv[i]}`);
  }
  if (!file) throw new Error('provide a live-mode A/B report JSON file');
  const target = path.resolve(file);
  const report = JSON.parse(fs.readFileSync(target, 'utf8'));
  const result = analyze(report);
  result.sourceFile = path.relative(process.cwd(), target);
  console.log(`paired browser A/B analysis — ${result.sourceFile}`);
  console.log(`  ${result.metrics[0].pairs} interleaved pairs; candidate − baseline; lower is better\n`);
  for (const note of result.measurementNotes) console.log(`  NOTE: ${note}`);
  console.log('  metric                     baseline   candidate      paired Δ     bootstrap 95% CI         wins/n       p');
  for (const metric of result.metrics) {
    const ci = metric.bootstrap95CI;
    const interval = ci ? `[${format(ci.low)}, ${format(ci.high)}] ${metric.unit}` : 'n/a';
    console.log(`  ${metric.name.padEnd(25)} ${format(metric.baselineMedian).padStart(8)} ${format(metric.candidateMedian).padStart(11)} ${(format(metric.medianPairedDifference) + ' ' + metric.unit).padStart(13)} ${interval.padStart(24)} ${String(metric.candidateWins).padStart(2)}/${metric.pairs} (${metric.ties} ties) ${metric.twoSidedSignTestP.toFixed(4).padStart(8)}`);
  }
  if (output) {
    const dest = path.resolve(output);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(result, null, 2) + '\n');
    console.log(`\nwrote ${output}`);
  }
  return result;
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error && error.stack || error); process.exitCode = 1; }
}

module.exports = { analyze, median, signTestP, bootstrapMedianCI, METRICS };
