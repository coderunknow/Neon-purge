#!/usr/bin/env node
/**
 * NEON PURGE — per-frame DOM work budget.
 *
 * `updateHUD()` and `syncUIState()` run on every animation frame. Every DOM API
 * call they make (querySelector, classList.*, setAttribute, style writes) is
 * main-thread work that competes with canvas painting, and on mobile it is the
 * dominant cost of the HUD. This test counts those calls deterministically —
 * no timers, no flakiness — and fails when the per-frame count grows.
 *
 * The budget is a REGRESSION GUARD, not a target: it is set from the measured
 * value after the change-detection work in this release, with a small margin.
 *
 * Run: node tests/dom-churn.js        (npm run test:perf)
 */

'use strict';

const { loadBundle } = require('../scripts/lib/harness');
const { measureDomChurn } = require('../scripts/lib/measure');

// Budgets: ops per combat frame, measured over 180 frames.
// Baseline before this release: 90.5 total (querySelector 21.0, classList 38.5,
// attributes 8.0, style/text 17.5, getElementById 5.5).
const BUDGET = {
  total: 20,
  querySelector: 2,
  querySelectorAll: 0,
  classList: 8,
  attributes: 2,
  styleWrites: 12,
  getElementById: 4,
};

let failures = 0;
function fail(msg) { failures++; console.error(`  FAIL ${msg}`); }
function ok(msg) { console.log(`  ok   ${msg}`); }

console.log('NEON PURGE DOM-churn budget (per combat frame)');

const bundle = loadBundle(process.argv[2]);
const { perFrame, frames, trackedNestedHudNodes } = measureDomChurn(bundle, { combatFrames: 180 });
const repeated = measureDomChurn(bundle, { combatFrames: 180 });
if (JSON.stringify(repeated.perFrame) !== JSON.stringify(perFrame)) fail('repeated fixed-seed DOM counts differ');
else ok('repeated fixed-seed DOM counts are identical');
if (!Number.isSafeInteger(trackedNestedHudNodes) || trackedNestedHudNodes < 1) fail('HUD subtree instrumentation missed nested controls');
else ok(`HUD subtree instrumentation includes ${trackedNestedHudNodes} nested element(s)`);

for (const [key, limit] of Object.entries(BUDGET)) {
  const value = perFrame[key];
  const rounded = Math.round(value * 100) / 100;
  if (!Number.isFinite(value)) { fail(`${key}: not measured`); continue; }
  if (value > limit) fail(`${key}/frame = ${rounded} exceeds budget ${limit} (measured over ${frames} frames)`);
  else ok(`${key}/frame = ${rounded} (budget ${limit})`);
}

// Sanity: a frame must actually be doing something, otherwise a broken harness
// would trivially "pass" the budgets above by measuring nothing.
if (!(perFrame.total > 0)) fail('total/frame must be > 0 — harness measured no work at all');
else if (perFrame.total < 1) fail(`total/frame = ${perFrame.total} looks implausibly low — check the harness`);
else ok(`total/frame = ${Math.round(perFrame.total * 100) / 100} (non-zero, harness is measuring)`);

console.log(`\n${failures === 0 ? 'DOM-CHURN BUDGET OK' : `DOM-CHURN BUDGET FAILED — ${failures} issue(s)`}`);
process.exit(failures ? 1 : 0);
