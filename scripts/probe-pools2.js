const path = require('path');
const { JSDOM } = require('jsdom');
const HARNESS = require('./lib/harness');
const BUNDLE = HARNESS.loadBundle(path.join(__dirname, '..', 'index.html'));
const dom = new JSDOM(HARNESS.buildTestHTML(BUNDLE, {}), { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true });
const win = dom.window, doc = win.document;
HARNESS.bootGame(win, BUNDLE);
const Q = win.__npQA;
let clock = Math.ceil(win.performance.now());
function advance(ms, step){ step = step || 50; for (let t = 0; t < ms; t += step){ const cb = win.__npRAFCbs.shift(); clock += step; if (cb) cb(clock); } }
const sizes = () => JSON.stringify(win.__npPoolSizes ? win.__npPoolSizes() : null);

doc.getElementById('startBtn').click(); doc.querySelector('.dbtn').click(); doc.getElementById('diffOkBtn').click();
advance(1500);
// Spawn enemy bullets and XP orbs directly through the runtime getters so the
// live lists are non-empty at save time.
for (let i = 0; i < 25; i++) Q.enemyShotForTest(700 + i, 700, 0.5, 0.01, 5, '#f00', 6);
const orbApi = Q.spawnOrbForTest || null;
console.log('spawnOrbForTest hook?', !!orbApi);
if (orbApi) for (let i = 0; i < 25; i++) orbApi(700 + i, 700, 3);
console.log('live counts', JSON.stringify(Q.getCounts()));
console.log('pool sizes before back-to-menu', sizes());
win.backToMenu();
advance(1600);
console.log('pool sizes after back-to-menu', sizes());
doc.getElementById('continueBtn').click();
advance(1600);
console.log('live counts after restore', JSON.stringify(Q.getCounts()));
console.log('pool sizes after restore', sizes());
console.log('grid after restore', JSON.stringify(Q.checkGridIntegrity()));
process.exit(0);
