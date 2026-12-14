#!/usr/bin/env node
// NEON PURGE — paired analysis of an A/B benchmark record.
//
// Why this exists: the A/B table that scripts/bench.js prints compares the MEDIAN OF
// EACH ARM. With this machine's ±12 % noise floor, two arms of the SAME file can show a
// +9 % median difference, so a median-of-medians delta cannot support a claim. The record
// now stores every repetition (results.<arm>.perRun), which makes the paired question
// answerable. New reports alternate AB/BA to balance first/second-position effects; older
// records ran AB only. Within each repetition the two arms are adjacent, and perRun arrays
// retain canonical arm order, so the PAIRED difference remains the observation.
//
// Outputs, per metric: median paired difference, a bootstrap 95 % confidence interval of
// that median, and an exact two-sided sign test (binomial, no normal approximation —
// n is 7-20, where approximations are wrong). Lower is better for every metric here.
//
// Run: node scripts/ab-stats.js benchmarks/ab-43246bf-final.json [--json out.json]

'use strict';

const fs = require('fs');
const path = require('path');

// name, perRun key, lowerIsBetter
const METRICS = [
  ['boot (ms)', 'bootMs', true],
  ['menu mean (ms)', 'menuMean', true],
  ['combat mean (ms)', 'combatMean', true],
  ['combat p95 (ms)', 'combatP95', true],
  ['combat p99 (ms)', 'combatP99', true],
  ['cycle mean (ms)', 'cyclesMean', true],
  ['heap growth (MB)', 'heapGrowthMB', true],
];

function median(xs) {
  const s = xs.slice().sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Exact two-sided sign test on n non-tied pairs with `wins` in the candidate's favour.
// H0: each pair is equally likely to favour either arm (p = 1/2).
function signTest(wins, n) {
  if (!n) return { wins: 0, n: 0, p: 1 };
  const binom = (k) => {
    let c = 1;
    for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
    return c;
  };
  const upper = () => { let s = 0; for (let k = wins; k <= n; k++) s += binom(k); return s / Math.pow(2, n); };
  const lower = () => { let s = 0; for (let k = 0; k <= wins; k++) s += binom(k); return s / Math.pow(2, n); };
  const p = Math.min(1, 2 * Math.min(upper(), lower()));
  return { wins, n, p };
}

// Bootstrap CI of the median paired difference. Deterministic: fixed seed, so a published
// interval can be reproduced from the record alone.
function bootstrapMedianCI(diffs, B, seed) {
  if (!diffs.length) return [NaN, NaN];
  let state = (seed || 20261210) >>> 0 || 1;
  const rnd = () => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state / 4294967296; };
  const meds = [];
  for (let b = 0; b < (B || 4000); b++) {
    const sample = [];
    for (let i = 0; i < diffs.length; i++) sample.push(diffs[Math.floor(rnd() * diffs.length)]);
    meds.push(median(sample));
  }
  meds.sort((a, b) => a - b);
  return [meds[Math.floor(0.025 * meds.length)], meds[Math.floor(0.975 * meds.length)]];
}

function analyse(record) {
  const A = record && record.results && record.results.baseline && record.results.baseline.perRun;
  const B = record && record.results && record.results.candidate && record.results.candidate.perRun;
  if (!Array.isArray(A) || !Array.isArray(B)) throw new Error('record has no results.<arm>.perRun — re-run bench.js --ab with a build that records repetitions');
  const hasBaselineProvenance = Object.prototype.hasOwnProperty.call(record, 'baselineCommit');
  const modernProvenance = record.provenanceSchema === 2
    && Object.prototype.hasOwnProperty.call(record, 'candidateCommit')
    && record.candidateCommit === (record.commit || null);
  const out = {
    provenanceSchema: modernProvenance ? 2 : 1,
    file: null, pairs: Math.min(A.length, B.length), seed: (record.config || {}).seed,
    baselineCommit: modernProvenance ? (record.baselineCommit || null)
      : (hasBaselineProvenance ? (record.baselineCommit || null) : (record.commit || null)),
    candidateCommit: modernProvenance ? (record.candidateCommit || null) : null,
    baselineSha256: record.results.baseline.sha256 || null, candidateSha256: record.results.candidate.sha256 || null,
    metrics: {},
  };
  for (const [name, key, lower] of METRICS) {
    const pairs = [];
    for (let i = 0; i < out.pairs; i++) {
      const a = A[i] && A[i][key], b = B[i] && B[i][key];
      if (typeof a === 'number' && typeof b === 'number' && isFinite(a) && isFinite(b)) pairs.push([a, b]);
    }
    // Paired difference oriented so NEGATIVE always means "candidate did better".
    const diffs = pairs.map(([a, b]) => b - a);
    const wins = diffs.filter((d) => d < 0).length;
    const ties = diffs.filter((d) => d === 0).length;
    const st = signTest(wins, diffs.length - ties);
    const ci = bootstrapMedianCI(diffs, 4000, 20261210);
    const baseMed = median(pairs.map((p) => p[0])), candMed = median(pairs.map((p) => p[1]));
    out.metrics[name] = {
      key, lowerIsBetter: lower,
      baselineMedian: baseMed, candidateMedian: candMed,
      deltaPct: baseMed ? (candMed - baseMed) / Math.abs(baseMed) * 100 : NaN,
      medianPairedDiff: median(diffs), ci95: ci,
      candidateBetterIn: wins, nNonTied: diffs.length - ties, ties,
      pValue: st.p, significant: st.p < 0.05,
      // Two different questions, both reported. The sign test asks whether the
      // DIRECTION is consistent (does the candidate win most pairs?); the bootstrap CI
      // asks whether the typical MAGNITUDE is away from zero. They can disagree — an
      // 11/15 split with a tight CI is exactly that case (combat mean in the published
      // record: p = 0.119 but CI [-0.059, -0.006]) — and collapsing them into one
      // "significant" flag would either overstate or discard real evidence.
      ciExcludesZero: ci[1] < 0 || ci[0] > 0,
    };
    out.metrics[name].verdict = !out.metrics[name].ciExcludesZero && !out.metrics[name].significant
      ? 'within noise'
      : (out.metrics[name].medianPairedDiff < 0 ? 'better' : 'worse')
        + (out.metrics[name].significant ? (out.metrics[name].medianPairedDiff < 0 ? ' (IMPROVED)' : ' (REGRESSED)') : ' (CI only)');
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  let file = null, jsonOut = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) throw new Error('--json requires an output path');
      jsonOut = argv[++i];
    } else if (a === '--help' || a === '-h') {
      console.log('usage: node scripts/ab-stats.js <ab-record.json> [--json out.json]');
      return 0;
    } else if (!a.startsWith('-') && !file) file = a;
    else throw new Error(`unknown option or unexpected argument: ${a}`);
  }
  if (!file) file = 'benchmarks/ab-43246bf-final.json';
  const target = path.resolve(file);
  if (!fs.existsSync(target)) { console.error('record not found: ' + target); return 1; }
  const record = JSON.parse(fs.readFileSync(target, 'utf8'));
  const out = analyse(record);
  out.file = path.relative(process.cwd(), target);

  console.log('NEON PURGE paired A/B analysis — ' + out.file);
  console.log('  baseline ' + record.results.baseline.path + '  (commit ' + (out.baselineCommit || 'UNSPECIFIED') + ', sha256 ' + (out.baselineSha256 || 'UNSPECIFIED') + ')');
  console.log('  candidate ' + record.results.candidate.path + '  (commit ' + (out.candidateCommit || 'UNSPECIFIED') + ', sha256 ' + (out.candidateSha256 || 'UNSPECIFIED') + ')');
  const orderDescription = (record.config || {}).armOrder || 'legacy AB order';
  console.log('  ' + out.pairs + ' pairs (' + orderDescription + '), seed ' + out.seed + ' — significance level 0.05');
  console.log('  (paired diffs are candidate minus baseline; negative = candidate better)\n');
  console.log('  metric                 baseline   candidate      Δ%    median diff     95% CI          better in    p      verdict');
  for (const name of Object.keys(out.metrics)) {
    const m = out.metrics[name];
    const verdict = m.verdict;
    // padStart/padEnd are applied to the composed cells: string concatenation binds
    // tighter than you expect, and '  [' + a + ', ' + b + ']'.padStart(10) pads the
    // one-character literal ']' instead of the field.
    const cell = (v, w, sign) => {
      const t = (sign && v > 0 ? '+' : '') + v.toFixed(3);
      return t.padStart(w);
    };
    console.log('  ' + name.padEnd(20)
      + ' ' + m.baselineMedian.toFixed(3).padStart(9)
      + ' ' + m.candidateMedian.toFixed(3).padStart(10)
      + ' ' + ((m.deltaPct >= 0 ? '+' : '') + m.deltaPct.toFixed(1) + '%').padStart(8)
      + ' ' + cell(m.medianPairedDiff, 11, true)
      + ('  [' + m.ci95[0].toFixed(3) + ', ' + m.ci95[1].toFixed(3) + ']').padStart(22)
      + ('   ' + m.candidateBetterIn + '/' + m.nNonTied).padEnd(12)
      + ' ' + m.pValue.toFixed(4).padStart(7) + '   ' + verdict);
  }
  if (jsonOut) {
    fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    fs.writeFileSync(path.resolve(jsonOut), JSON.stringify(out, null, 2) + '\n');
    console.log('\nwrote ' + jsonOut);
  }
  return 0;
}

if (require.main === module) {
  try { process.exit(main()); }
  catch (error) { console.error('A/B STATS:', error.message); process.exit(2); }
}

module.exports = { analyse, signTest, median, bootstrapMedianCI, METRICS };
