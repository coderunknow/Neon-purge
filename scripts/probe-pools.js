// Scratch probe 2: pool accounting across checkpoint save/restore + newGame.
const path = require('path');
const { JSDOM } = require('jsdom');
const HARNESS = require('./lib/harness');
const BUNDLE = HARNESS.loadBundle(path.join(__dirname, '..', 'index.html'));

const Q_UNUSED = null; const dom = new JSDOM(HARNESS.buildTestHTML(BUNDLE, {}), {
  url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
});
const win = dom.window, doc = win.document;
const boot = HARNESS.bootGame(win, BUNDLE);
if (boot.thrown) { console.log("BOOT THREW", boot.thrown.stack); process.exit(1); }
const Q = win.__npQA;

let clock = Math.ceil(win.performance.now());
function advance(ms, step){ step = step || 50; for (let t = 0; t < ms; t += step){ const cb = win.__npRAFCbs.shift(); clock += step; if (cb) cb(clock); } }
function startRun(){ doc.getElementById('startBtn').click(); doc.querySelector('.dbtn').click(); doc.getElementById('diffOkBtn').click(); advance(1500); }

startRun();
advance(6000, 50);
// Build up enemy bullets + orbs, then save the run and restore it.
for (let i = 0; i < 20; i++) Q.enemyShotForTest(700 + i, 700, 0.5, 0.01, 5, '#f00', 6);
Q.spawnEnemyForTest('grunt', 900, 900);
advance(100, 50);
console.log('live ebullets', Q.getEBulletsLen(), 'counts', JSON.stringify(Q.getCounts()));
const stats0 = Q.poolStats();
console.log('pool stats BEFORE save/restore', JSON.stringify(stats0));

// Save via back-to-menu, then CONTINUE (restoreRunSnapshot).
win.backToMenu();
advance(1600, 50);
console.log('continue visible?', doc.getElementById('continueBtn').style.display, doc.getElementById('continueBtn').getAttribute('aria-hidden'));
doc.getElementById('continueBtn').click();
advance(1600, 50);
const stats1 = Q.poolStats();
console.log('pool stats AFTER restore', JSON.stringify(stats1));
console.log('after restore counts', JSON.stringify(Q.getCounts()), 'ebullets', Q.getEBulletsLen());

console.log('\n--- newGame pool clearing ---');
// Grow ebullet/ghost pools then start a brand-new run.
for (let i = 0; i < 30; i++) Q.enemyShotForTest(800 + i, 800, 0.5, 0.01, 5, '#f00', 6);
Q.releaseEBulletsForTest();
for (let i = 0; i < 10; i++) { const g = Q.getGhostForTest(); if (g) Q.freeGhostForTest(g); }
const before = JSON.stringify(win.__npPoolSizes ? win.__npPoolSizes() : 'no __npPoolSizes');
console.log('pool sizes before newGame', before);
win.newGame();
console.log('pool sizes after newGame', JSON.stringify(win.__npPoolSizes ? win.__npPoolSizes() : 'no __npPoolSizes'));
console.log('grid integrity right after newGame', JSON.stringify(Q.checkGridIntegrity()));
dom.window.close();
process.exit(0);
