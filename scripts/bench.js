// NEON PURGE — headless simulation benchmark (jsdom + Node)
//
// Measures the GAME-LOGIC cost per frame (update() throughput) plus boot and
// sustained-run memory behavior. This is a HEADLESS PROXY: jsdom does not
// paint, layout, or run a real browser engine, so these numbers are NOT
// browser FPS, GPU time, input latency, or battery usage. Those metrics are
// NOT MEASURABLE in this environment (no browser binaries available; see
// docs/TESTING.md) and must be measured on real devices/CI with Playwright.
//
// Baseline vs candidate: run this script on main (88b6982) and on the
// candidate branch, then compare the summary blocks.
//
// Usage: node scripts/bench.js [index.html path]   (defaults to ./index.html)
//
// Output: raw per-workload frame-time samples plus summary statistics.

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML_PATH = process.argv[2] || path.resolve(__dirname, '../index.html');
const HTML = fs.readFileSync(HTML_PATH, 'utf8');

const STUBS = `(function installTestStubs(){
  const noop=function(){};
  if(typeof window.ResizeObserver==='undefined'){
    window.ResizeObserver=function(){};
    window.ResizeObserver.prototype.observe=noop;
    window.ResizeObserver.prototype.unobserve=noop;
    window.ResizeObserver.prototype.disconnect=noop;
  }
  if(typeof HTMLCanvasElement!=='undefined'){
    const gradientStub=new Proxy({}, { get:(t,k)=>{if(k==='then')return undefined; return noop;} });
    const ctxProxy=new Proxy({}, { get:(t,k)=>{ if(k==='then')return undefined; if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>gradientStub; return noop; } });
    Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{ value:function(type){ if(type==='2d'||type==='webgl'||type==='webgl2') return ctxProxy; return null; }, configurable:true,writable:true });
  }
  function FakeGain(){this.gain={value:1};this.connect=noop;this.disconnect=noop;}
  function FakeAC(){
    this.state='running'; this.destination={addEventListener:noop,removeEventListener:noop};
    this.createGain=()=>new FakeGain();
    this.createDynamicsCompressor=()=>({connect:noop,disconnect:noop,threshold:{value:0},knee:{value:0},ratio:{value:0},attack:{value:0},release:{value:0}});
    this.resume=()=>Promise.resolve();this.suspend=noop;this.close=noop;this.addEventListener=noop;this.removeEventListener=noop;
  }
  if(typeof window.AudioContext==='undefined')window.AudioContext=FakeAC;
  if(typeof window.webkitAudioContext==='undefined')window.webkitAudioContext=FakeAC;
  if(typeof window.Audio==='undefined'){
    window.Audio=function(){ this.src='';this.volume=1;this._lastSrcKey=null; this.play=()=>Promise.resolve();this.pause=noop;this.load=noop; this.addEventListener=noop;this.removeEventListener=noop; this.onended=null;this.onerror=null; };
  }
  if(typeof HTMLMediaElement!=='undefined'){
    Object.defineProperty(HTMLMediaElement.prototype,'load',{value:noop,configurable:true,writable:true});
    Object.defineProperty(HTMLMediaElement.prototype,'play',{value:()=>Promise.resolve(),configurable:true,writable:true});
  }
  if(typeof window.fetch==='undefined')window.fetch=()=>Promise.resolve({ok:true,status:200,type:'opaque'});
  window.__npRAFCbs=[];
  window.requestAnimationFrame=function(cb){window.__npRAFCbs.push(cb);return window.__npRAFCbs.length;};
  window.cancelAnimationFrame=function(){};
  if(typeof window.matchMedia==='undefined'){window.matchMedia=function(){return{matches:false,addEventListener:noop,removeEventListener:noop};};}
})();`;

const CG_ADS = 'window.CG_ADS_ENABLED=false;';

function extractJS(html, startMarker, endMarker){
  const s = html.indexOf(startMarker); const e = html.indexOf(endMarker, s);
  if(s === -1 || e === -1) throw new Error('cannot find ' + startMarker);
  return html.slice(s + startMarker.length, e);
}
const platformScript = extractJS(HTML, '<script>\n', '</script>');
const bodyOpen = HTML.indexOf('<body ');
const bodyClose = HTML.indexOf('</body>', bodyOpen);
const bodyInner = HTML.slice(HTML.indexOf('>', bodyOpen) + 1, bodyClose);
const gameTagOpen = '<script>(() => {';
const gameTagClose = '})();</script>';
const gs = bodyInner.indexOf(gameTagOpen);
const ge = bodyInner.indexOf(gameTagClose, gs);
const gameHtml = bodyInner.slice(gs, ge + gameTagClose.length);
const gameScript = gameHtml.slice(gameTagOpen.length, gameHtml.length - gameTagClose.length);
const bodyInnerNoGame = bodyInner.slice(0, gs) + bodyInner.slice(ge + gameTagClose.length);

function buildTestHTML(){
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Bench</title></head><body>${bodyInnerNoGame}</body></html>`;
}

function bootGame(win, html){
  const errs = [];
  win.addEventListener('error', (e) => { errs.push(String(e.message || e)); }, true);
  win.addEventListener('unhandledrejection', (e) => { errs.push(String(e.reason || e)); }, true);
  let thrown = null;
  try{
    win.eval(STUBS);
    win.eval(platformScript);
    win.eval(CG_ADS);
    win.document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
    win.eval(gameScript);
  }catch(e){ thrown = e; }
  return { win, errs, thrown };
}

function tickGame(win, now){
  const cbs = win.__npRAFCbs;
  const cb = cbs.shift();
  if(!cb) throw new Error('no rAF callback queued at t=' + now);
  cb(now);
}

function advanceFrames(win, count, stepMs){
  let t = 0;
  for(let i = 0; i < count; i++){ t += stepMs; tickGame(win, t); }
}

function click(el){ if(!el) throw new Error('click on missing element'); el.click(); }

const T0 = process.hrtime.bigint();
const dom = new JSDOM(buildTestHTML(), { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, resources: 'usable' });
const win = dom.window;
const boot = bootGame(win, buildTestHTML());
const T1 = process.hrtime.bigint();
if (boot.thrown) { console.error('BOOT THREW', boot.thrown); process.exit(2); }
if (boot.errs.length) { console.error('BOOT ERRORS', boot.errs); process.exit(2); }
const bootMs = Number(T1 - T0) / 1_000_000;
process.stdout.write('boot ok '+bootMs.toFixed(2)+'ms\n');

const QA = win.__npQA;
const doc = win.document;
const stateOf = () => QA ? QA.getState() : doc.body.dataset.state;

// --- workload W1: menu frames (render only) ---
const W1 = { name: 'menu (render-only)', samples: [] };
let t = 0;
for (let i = 0; i < 300; i++) { t += 16; const s = process.hrtime.bigint(); tickGame(win, t); const e = process.hrtime.bigint(); W1.samples.push(Number(e - s) / 1_000_000); }

// --- workload W2: normal combat — start a Classic run, drive 600 frames (10 s sim) ---
click(doc.getElementById('startBtn'));
click(doc.querySelector('.dbtn'));
click(doc.getElementById('diffOkBtn'));
advanceFrames(win, 80, 16); // commit the 1200ms menu->playing transition
process.stdout.write('reached playing\n');
if (stateOf() !== 'playing') { console.error('failed to reach playing state, got ' + stateOf()); process.exit(2); }

const W2 = { name: 'combat (playing, natural spawn)', samples: [] };
t = 0;
for (let i = 0; i < 600; i++) { t += 16; const s = process.hrtime.bigint(); tickGame(win, t); const e = process.hrtime.bigint(); W2.samples.push(Number(e - s) / 1_000_000); }

process.stdout.write('W2 done\n');
const memAfterCombat = process.memoryUsage();

// --- workload W3: sustained repeated runs — start → run 40 frames → backToMenu × 15 ---
const W3 = { name: 'sustained repeated runs (cycles)', cycles: [], heapAfterEach: [] };
for (let c = 0; c < 15; c++) {
  win.backToMenu();
  advanceFrames(win, 80, 16); // menu transition
  const c0 = process.hrtime.bigint();
  click(doc.getElementById('startBtn'));
  click(doc.querySelector('.dbtn'));
  click(doc.getElementById('diffOkBtn'));
  advanceFrames(win, 40, 16);
  advanceFrames(win, 40, 16);
  const c1 = process.hrtime.bigint();
  W3.cycles.push(Number(c1 - c0) / 1_000_000);
  W3.heapAfterEach.push(process.memoryUsage().heapUsed);
}

process.stdout.write('W3 done\n');
const memFinal = process.memoryUsage();

// Statistics helper
function stats(samples){
  const s = [...samples].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const med = s[Math.floor(s.length / 2)];
  const p95 = s[Math.floor(s.length * 0.95)];
  const p99 = s[Math.floor(s.length * 0.99)];
  const max = s[s.length - 1];
  return { n: s.length, mean, med, p95, p99, max };
}

function fmt(n){ return Number.isFinite(n) ? n.toFixed(3) : 'n/a'; }

console.log(`NEON PURGE headless simulation benchmark`);
console.log(`target: ${HTML_PATH}`);
console.log(`node: ${process.version}`);
console.log(`boot time (ms): ${bootMs.toFixed(2)}`);
console.log(`mem heapUsed start (MB): ${(process.memoryUsage().heapUsed / 1048576).toFixed(2)}`);
console.log();
for (const w of [W1, W2]) {
  const st = stats(w.samples);
  console.log(`== ${w.name} ==`);
  console.log(`  frames: ${st.n}  mean/frame: ${fmt(st.mean)} ms  median: ${fmt(st.med)} ms  p95: ${fmt(st.p95)} ms  p99: ${fmt(st.p99)} ms  max: ${fmt(st.max)} ms`);
  console.log(`  frames > 16.67 ms (1 frame @60fps): ${w.samples.filter(x => x > 16.67).length}`);
  console.log();
}
console.log(`== ${W3.name} ==`);
console.log(`  cycles: ${W3.cycles.length}`);
console.log(`  cycle mean/med/max (ms): ${fmt(W3.cycles.reduce((a,b)=>a+b,0)/W3.cycles.length)} / ${fmt(W3.cycles.slice().sort((a,b)=>a-b)[Math.floor(W3.cycles.length/2)])} / ${fmt(Math.max(...W3.cycles))}`);
console.log(`  heapUsed after each cycle (MB): ${W3.heapAfterEach.map(h => (h / 1048576).toFixed(2)).join(', ')}`);
console.log(`  heap growth first->last (MB): ${((memFinal.heapUsed - W3.heapAfterEach[0]) / 1048576).toFixed(2)}`);
console.log(`  mem heapUsed final (MB): ${(memFinal.heapUsed / 1048576).toFixed(2)}`);
console.log(`  mem rss final (MB): ${(memFinal.rss / 1048576).toFixed(2)}`);
console.log(`  state after sustained runs: ${stateOf()}`);
