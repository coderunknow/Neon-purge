// NEON PURGE — modular source assembly.
//
// The playable runtime is a single index.html (so it can be hosted and opened
// with zero build step). The game logic, however, is maintained as ordered
// modules under src/. This module re-inlines those modules back into the
// <script>(() => { ... })();</script> block of index.html.
//
// The assembly is byte-for-byte: the concatenated src/ modules reproduce the
// original inline script exactly, so the built index.html is identical to the
// pre-modularization file. `checkSync()` enforces that in CI.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC_DIR = path.join(ROOT, 'src');
const INDEX = path.join(ROOT, 'index.html');

const OPEN_TAG = '<script>(() => {';
const CLOSE_TAG = '})();</script>';

// Ordered list of source modules. Kept explicit so the build order is stable
// and independent of filesystem enumeration order.
const MODULES = [
  '00-bootstrap',
  '01-viewport-layout',
  '02-math-grid-effects',
  '03-storage-i18n-graphics',
  '04-audio',
  '05-core-state',
  '06-economy-shop-pools',
  '07-weather-quests-artifacts',
  '08-view-input',
  '09-ui-panels',
  '10-game-actions-skills',
  '11-collision-update',
  '12-boss-death',
  '13-render',
  '14-hud-loop-lifecycle',
  '15-menu-meta-patches',
  '16-boot-exports',
];

function readModules() {
  return MODULES.map((name) => {
    const p = path.join(SRC_DIR, name + '.js');
    if (!fs.existsSync(p)) throw new Error('missing source module: ' + p);
    return fs.readFileSync(p, 'utf8');
  });
}

// Returns the index.html that would be produced by assembling src/ into the
// main inline script block, without writing anything.
function buildHtml() {
  const html = fs.readFileSync(INDEX, 'utf8');
  const oi = html.indexOf(OPEN_TAG);
  if (oi < 0) throw new Error('main inline script opener not found in index.html');
  const ci = html.lastIndexOf(CLOSE_TAG);
  if (ci < 0 || ci < oi) throw new Error('main inline script closer not found in index.html');
  const head = html.slice(0, oi + OPEN_TAG.length);
  const tail = html.slice(ci);
  const body = readModules().join('');
  return head + body + tail;
}

function assemble() {
  const out = buildHtml();
  fs.writeFileSync(INDEX, out);
  return out;
}

function checkSync() {
  const current = fs.readFileSync(INDEX, 'utf8');
  const expected = buildHtml();
  return { sync: current === expected, current, expected };
}

module.exports = { MODULES, buildHtml, assemble, checkSync, SRC_DIR, INDEX };
