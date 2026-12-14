// Scratch audit probe (not part of CI): reproduces candidate defects found by
// reading src/. Prints evidence only; never mutates the repo.
const path = require('path');
const { JSDOM } = require('jsdom');
const HARNESS = require('./lib/harness');
const REPO = path.join(__dirname, '..');
const HTML_PATH = process.argv[2] || path.join(REPO, 'index.html');
const BUNDLE = HARNESS.loadBundle(HTML_PATH);

const dom = new JSDOM(HARNESS.buildTestHTML(BUNDLE, {}), {
  url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
});
const win = dom.window, doc = win.document;
const boot = HARNESS.bootGame(win, BUNDLE);
if (boot.thrown) { console.log('BOOT THREW', boot.thrown.stack); process.exit(1); }

let clock = Math.ceil(win.performance.now());
function tick(now){ const cb = win.__npRAFCbs.shift(); if (cb) cb(now); }
function advance(ms, step){ step = step || 50; for (let t = 0; t < ms; t += step){ clock += step; tick(clock); } }
function startRun(){
  doc.getElementById('startBtn').click();
  doc.querySelector('.dbtn').click();
  doc.getElementById('diffOkBtn').click();
}

console.log('=== P1: spatial grid staleness right after newGame() ===');
startRun();
// The scene transition is running; no update() frames yet.
console.log('grid right after start (before first update):', JSON.stringify(win.__npQA.checkGridIntegrity()),
  'counts', JSON.stringify(win.__npQA.getCounts()));
advance(3000, 50);
console.log('grid after 3s play:', JSON.stringify(win.__npQA.checkGridIntegrity()));
// Now restart a run from within the same live grid state.
win.newGame();
console.log('grid immediately after newGame():', JSON.stringify(win.__npQA.checkGridIntegrity()),
  'counts', JSON.stringify(win.__npQA.getCounts()));
console.log('gridQuery near player returns stale entities?', win.__npQA.gridQueryLen(win.__npQA.getPlayerX(), win.__npQA.getPlayerY(), 1200));

console.log('\n=== P2: ebullets/orbs pool release on checkpoint restore ===');
advance(2000, 50);
win.__npQA.poolStatsReset();
for (let i = 0; i < 15; i++) win.__npQA.enemyShotForTest(600 + i, 600, 0.5, 3, 5, '#f00', 6);
console.log('ebullets live', win.__npQA.getEBulletsLen());
win.__npQA.saveRunSnapshot ? console.log('has saveRunSnapshot') : console.log('no saveRunSnapshot hook');

console.log('\n=== P3: banner i18n in Vietnamese ===');
const langBtn = doc.getElementById('langToggle');
langBtn.click();
advance(100, 50);
console.log('documentElement.lang =', doc.documentElement.lang);
const banner = doc.getElementById('banner');
win.__npQA.spawnMiniBossForTest();
advance(50, 50);
console.log('banner after miniboss spawn:', JSON.stringify(banner.textContent));

console.log('\n=== P4: quest widget language (vi) ===');
const qw = doc.getElementById('questWidget');
console.log('quest widget:', JSON.stringify(qw.textContent.replace(/\s+/g, ' ').slice(0, 220)));

console.log('\n=== P5: a11y attributes ===');
console.log('banner attrs:', banner.getAttributeNames().map(a => a + '=' + banner.getAttribute(a)).join(' | '));
const at = doc.getElementById('achieveToast');
console.log('achieveToast attrs:', at.getAttributeNames().map(a => a + '=' + at.getAttribute(a)).join(' | '));
console.log('dailyWrap aria-label:', doc.getElementById('dailyContractProgressWrap').getAttribute('aria-label'));

console.log('\n=== P6: floaters language ===');
win.__npQA.setLang && win.__npQA.setLang('vi');
console.log('trForTest("HOLD X TO DISMANTLE") =', JSON.stringify(win.__npQA.trForTest('HOLD X TO DISMANTLE')));
console.log('trForTest("DODGE") =', JSON.stringify(win.__npQA.trForTest('DODGE')));
console.log('trForTest("PITY DROP") =', JSON.stringify(win.__npQA.trForTest('PITY DROP')));
console.log('trForTest("MINI-BOSS APPEARED!") =', JSON.stringify(win.__npQA.trForTest('MINI-BOSS APPEARED!')));

dom.window.close();
