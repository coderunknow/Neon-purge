#!/usr/bin/env node
// NEON PURGE — exact DOM-node cost of a quest-progress burst.
//
// Wall-clock deltas on this shared sandbox sit inside the A/A noise floor (an
// identical-bytes A/A run here still reports up to +9 % on boot), so the quest-widget
// optimization is priced with a counter instead: how many DOM elements the quest
// renderer creates while visible quest state changes a fixed number of times.
// There is no timing measurement in this file, which is what makes it reproducible
// across machines and CI runners.
//
// Both bundles are driven through __npQA.installQuestProbe, the only quest hook that
// exists in the frozen baseline as well as the candidate, so neither side gets a
// purpose-built fast path. Each call ends in updateQuestUI(), which is the same
// renderer entry point killEnemy() -> trackQuestEvent() uses in real play.
//
// Run: node scripts/quest-dom-cost.js [index.html ...]
'use strict';

const path = require('path');
const HARNESS = require('./lib/harness');

const CHANGES = 120;
const BUDGET_NEW_NODES = 12;

async function measure(bundlePath) {
  const bundle = HARNESS.loadBundle(bundlePath);
  const dom = new (require('jsdom').JSDOM)(HARNESS.buildTestHTML(bundle, {}), {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
  });
  const win = dom.window;
  const doc = win.document;
  const boot = HARNESS.bootGame(win, bundle, { desktop: true });
  if (boot.thrown) throw boot.thrown;

  const clock = HARNESS.frameClock();
  clock.run(win, 10, 50);
  doc.querySelector('#startBtn').click();
  const hard = doc.querySelector('.dbtn[data-d="2"]');
  if (hard) hard.click();
  doc.querySelector('#diffOkBtn').click();
  let guard = 0;
  while (doc.body.dataset.state !== 'playing' && guard++ < 900) clock.next(win, 16);

  const qa = win.__npQA;
  if (!qa || typeof qa.installQuestProbe !== 'function') {
    dom.window.close();
    return { probed: false, created: 0, appended: 0, removed: 0 };
  }
  // Two slots that both change on every call: the main quest target and the first
  // side quest target both alternate, so a diffing renderer cannot skip the burst.
  let created = 0;
  let appended = 0;
  let removed = 0;
  const widget = doc.getElementById('questWidget');
  const origCreate = doc.createElement.bind(doc);
  const origAppend = widget.appendChild.bind(widget);
  const origRemove = widget.removeChild.bind(widget);
  doc.createElement = function (tag) { created++; return origCreate(tag); };
  widget.appendChild = function (node) { appended++; return origAppend(node); };
  widget.removeChild = function (node) { removed++; return origRemove(node); };
  try {
    for (let i = 0; i < CHANGES; i++) {
      qa.installQuestProbe('kill_any', 'kill', 'any', 50 + (i % 2), i % 3 === 0);
      qa.installQuestProbe('pickup_mat', 'pickup', 'material', 30 + (i % 2), false);
    }
  } finally {
    doc.createElement = origCreate;
    widget.appendChild = origAppend;
    widget.removeChild = origRemove;
  }
  const cards = widget.querySelectorAll('.questCard').length;
  const titles = [...widget.querySelectorAll('.qTtl')].map((n) => n.textContent.trim());
  const runs = qa.getQuest();
  // bootGame arms async browser-API work (music bootstrap, preloads). Closing the
  // window first makes those callbacks throw against a dead document and the
  // process dies before printing anything — let them settle while it is live.
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  return { probed: true, created, appended, removed, cards, titles, mainId: runs && runs.mainId };
}

async function main() {
const targets = process.argv.slice(2);
const files = targets.length ? targets : [path.join(__dirname, '..', 'index.html')];
console.log(`NEON PURGE quest-widget DOM cost over ${CHANGES * 2} quest-state changes`);
let failures = 0;
const measured = [];
for (const file of files) {
  try {
    const r = await measure(file);
    if (!r.probed) {
      console.error(`  FAIL ${file}: __npQA.installQuestProbe unavailable — cannot price this bundle`);
      failures++;
      continue;
    }
    measured.push(r);
    console.log(`  ${path.basename(file)}: createElement ${r.created}, widget append ${r.appended}, `
      + `widget remove ${r.removed}, cards in DOM ${r.cards}`);
  } catch (e) {
    console.error(`  FAIL ${file}: ${e.message}`);
    failures++;
  }
}
  // Reference bundles supplied from outside the repo (a frozen A/B baseline) are
  // reported for comparison only. The budget gates the repo's own artifact —
  // asserting it against an intentionally-unoptimized baseline would be meaningless.
  const repoDir = path.resolve(__dirname, '..');
  const gated = files
    .map((f, i) => [path.resolve(f), measured[Math.min(i, measured.length - 1)]])
    .filter(([f, r]) => r && f.startsWith(repoDir + path.sep));
  if (!failures && gated.length) {
    const worst = Math.max(...gated.map(([, r]) => r.created));
    if (worst > BUDGET_NEW_NODES) {
      console.error(`  FAIL worst node-creation count ${worst} exceeds budget ${BUDGET_NEW_NODES}`);
      failures++;
    } else {
      console.log(`  ok   in-repo bundles stay within ${BUDGET_NEW_NODES} node creations per ${CHANGES * 2}-change burst`);
    }
  }
if (failures) { console.error('\nQUEST-DOM COST FAILED'); process.exitCode = 1; return; }
console.log('\nQUEST-DOM COST OK');
}

main().catch((e) => { console.error('QUEST-DOM COST FAILED:', e.stack || e); process.exitCode = 1; });
