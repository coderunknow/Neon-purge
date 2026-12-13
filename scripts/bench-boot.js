#!/usr/bin/env node
// NEON PURGE — interleaved, in-process boot micro-benchmark.
//
//   node scripts/bench-boot.js <baseline.html> <candidate.html> [reps=10]
//
// Each repetition boots a fresh jsdom window; the order alternates (A,B / B,A)
// so warm-up and drift affect both arms equally. Reports the median and the
// minimum per arm. Use it to check a boot-time claim that the child-process
// A/B (scripts/bench.js) cannot resolve: a cold child boot adds JIT noise that
// is larger than the effect being measured.
'use strict';
const H = require('./lib/harness');

const [pathA, pathB, repsArg, ...extraArgs] = process.argv.slice(2);
if (!pathA || !pathB || extraArgs.length) {
  console.error('usage: node scripts/bench-boot.js <baseline.html> <candidate.html> [reps=10]');
  process.exit(2);
}
const reps = repsArg === undefined ? 10 : Number(repsArg);
if (!Number.isSafeInteger(reps) || reps < 1) {
  console.error('BENCH BOOT: reps must be a positive safe integer');
  process.exit(2);
}
const bundles = { A: H.loadBundle(pathA), B: H.loadBundle(pathB) };
const times = { A: [], B: [] };

for (let i = 0; i < reps; i++) {
  const order = i % 2 ? ['B', 'A'] : ['A', 'B'];
  for (const arm of order) {
    const t0 = process.hrtime.bigint();
    const res = H.boot(bundles[arm]);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    // Close the window so the game's interval timers do not pile up across
    // repetitions; outstanding timers keep each jsdom window alive.
    if (res.dom) res.dom.window.close();
    if (res.thrown) throw res.thrown;
    times[arm].push(ms);
  }
}

const median = (xs) => {
  const s = [...xs].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const report = {
  reps,
  baseline: { median: +median(times.A).toFixed(2), min: +Math.min(...times.A).toFixed(2), samples: times.A.map((x) => +x.toFixed(1)) },
  candidate: { median: +median(times.B).toFixed(2), min: +Math.min(...times.B).toFixed(2), samples: times.B.map((x) => +x.toFixed(1)) },
};
report.deltaMedianPct = +(((report.candidate.median - report.baseline.median) / report.baseline.median) * 100).toFixed(1);
console.log(JSON.stringify(report, null, 2));
process.exit(0);
