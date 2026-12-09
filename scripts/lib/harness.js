// NEON PURGE — shared headless boot harness.
//
// Single source of truth for loading the real `index.html` single-file bundle
// into jsdom with browser-API stubs. Used by:
//   - test/neon-purge.js   (behavioural test suite)
//   - tests/dom-churn.js   (per-frame DOM work budget)
//   - scripts/bench.js     (A/B benchmark)
//
// Keeping the stubs in one place removes ~320 duplicated lines and guarantees
// that every suite exercises the exact same runtime environment.
//
// NOTE: jsdom does not paint or lay out. Everything here measures logic + DOM
// API traffic, not browser frame rate. See docs/TESTING.md.

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_HTML_PATH = path.join(REPO_ROOT, 'index.html');

// ---------------------------------------------------------------------------
// Browser stubs. Installed in the jsdom window BEFORE the game bundle is
// evaluated, so feature detection sees a usable environment.
// ---------------------------------------------------------------------------
const STUBS = `(function installTestStubs(){
  // jsdom defines window.ontouchstart, which the game's mobile detection reads
  // as a coarse pointer. Deleting it makes jsdom match a real desktop browser,
  // so keyboard-driven tests exercise the desktop input path.
  if(window.__npForceDesktop){ try{ delete window.ontouchstart; }catch(_){ } }
  const noop=function(){};
  // ResizeObserver: the game constructs it unconditionally at boot.
  if(typeof window.ResizeObserver==='undefined'){
    window.ResizeObserver=function(){};
    window.ResizeObserver.prototype.observe=noop;
    window.ResizeObserver.prototype.unobserve=noop;
    window.ResizeObserver.prototype.disconnect=noop;
  }
  // CanvasRenderingContext2D stub: logic tests do not need real painting.
  // Gradient-returning methods must return objects (buildVignette calls
  // addColorStop on the result); anything else is a harmless noop.
  if(typeof HTMLCanvasElement!=='undefined'){
    const gradientStub=new Proxy({},{
      get:(t,k)=>{if(k==='then')return undefined; return noop;}
    });
    const ctxProxy=new Proxy({},{
      get:(t,k)=>{
        if(k==='then')return undefined;
        if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>gradientStub;
        return noop;
      }
    });
    // jsdom's prototype getter is non-writable; use defineProperty to force the stub.
    Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{
      value:function(type){
        if(type==='2d'||type==='webgl'||type==='webgl2') return ctxProxy;
        return null;
      },
      configurable:true,writable:true
    });
  }
  // AudioContext stub.
  function FakeGain(){this.gain={value:1};this.connect=noop;this.disconnect=noop;}
  function FakeAC(){
    this.state='running';
    this.destination={addEventListener:noop,removeEventListener:noop};
    this.createGain=()=>new FakeGain();
    this.createDynamicsCompressor=()=>({
      connect:noop,disconnect:noop,
      threshold:{value:0},knee:{value:0},ratio:{value:0},attack:{value:0},release:{value:0}
    });
    this.resume=()=>Promise.resolve();this.suspend=noop;this.close=noop;
    this.addEventListener=noop;this.removeEventListener=noop;
  }
  if(typeof window.AudioContext==='undefined')window.AudioContext=FakeAC;
  if(typeof window.webkitAudioContext==='undefined')window.webkitAudioContext=FakeAC;
  // HTMLAudioElement stub.
  if(typeof window.Audio==='undefined'){
    window.Audio=function(){
      this.src='';this.volume=1;this._lastSrcKey=null;
      this.play=()=>Promise.resolve();this.pause=noop;this.load=noop;
      this.addEventListener=noop;this.removeEventListener=noop;
      this.onended=null;this.onerror=null;
    };
  }
  // HTMLMediaElement stub: jsdom doesn't implement load()/play(); the game
  // starts music at boot, so stub these to avoid floods of "Not implemented".
  if(typeof HTMLMediaElement!=='undefined'){
    Object.defineProperty(HTMLMediaElement.prototype,'load',{value:noop,configurable:true,writable:true});
    Object.defineProperty(HTMLMediaElement.prototype,'play',{value:()=>Promise.resolve(),configurable:true,writable:true});
  }
  // fetch stub (music preloading).
  if(typeof window.fetch==='undefined')window.fetch=()=>Promise.resolve({ok:true,status:200,type:'opaque'});
  // rAF stub: callers drive the game loop manually with chosen timestamps.
  window.__npRAFCbs=[];
  window.requestAnimationFrame=function(cb){window.__npRAFCbs.push(cb);return window.__npRAFCbs.length;};
  window.cancelAnimationFrame=function(){};
  // Defensive stubs the feature-detects guard on.
  if(typeof window.matchMedia==='undefined'){
    window.matchMedia=function(){return{matches:false,addEventListener:noop,removeEventListener:noop};};
  }
})();`;

const CG_ADS = 'window.CG_ADS_ENABLED=false;';

// ---------------------------------------------------------------------------
// HTML slicing: the bundle is one inline <script>(() => { ... })();</script>
// ---------------------------------------------------------------------------
const GAME_TAG_OPEN = '<script>(() => {';
const GAME_TAG_CLOSE = '})();</script>';

function extractJS(html, startMarker, endMarker) {
  const s = html.indexOf(startMarker);
  const e = html.indexOf(endMarker, s);
  if (s === -1 || e === -1) throw new Error('cannot find ' + startMarker);
  return html.slice(s + startMarker.length, e);
}

/**
 * Split index.html into its parts once, so callers can boot repeatedly.
 * @param {string} [htmlPath] path to the single-file runtime
 */
function loadBundle(htmlPath) {
  const resolved = htmlPath || DEFAULT_HTML_PATH;
  const html = fs.readFileSync(resolved, 'utf8');

  // CrazyGames platform detect (head) — JS only, no <script> tags.
  const platformScript = extractJS(html, '<script>\n', '</script>');

  const bodyOpen = html.indexOf('<body ');
  const bodyClose = html.indexOf('</body>', bodyOpen);
  if (bodyOpen === -1 || bodyClose === -1) throw new Error('cannot find <body> in ' + resolved);
  const bodyInner = html.slice(html.indexOf('>', bodyOpen) + 1, bodyClose);

  const gs = bodyInner.indexOf(GAME_TAG_OPEN);
  const ge = bodyInner.indexOf(GAME_TAG_CLOSE, gs);
  if (gs === -1 || ge === -1) throw new Error('cannot find game bundle <script> in ' + resolved);
  const gameHtml = bodyInner.slice(gs, ge + GAME_TAG_CLOSE.length);
  const gameScript = gameHtml.slice(GAME_TAG_OPEN.length, gameHtml.length - GAME_TAG_CLOSE.length);
  const bodyInnerNoGame = bodyInner.slice(0, gs) + bodyInner.slice(ge + GAME_TAG_CLOSE.length);

  return {
    htmlPath: resolved,
    html,
    platformScript,
    gameScript,
    bodyInnerNoGame,
    // Body markup with the bundle stripped: safe to assign via innerHTML.
    bodyMarkup: html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1],
  };
}

/**
 * Build a minimal test document (head + stripped body).
 * @param {{settingsJson?:string, settings?:object}} [opts]
 */
function buildTestHTML(bundle, opts) {
  opts = opts || {};
  let head = '<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>NEON PURGE Test</title>';
  if (opts.settingsJson) {
    head += `<script>localStorage.setItem('np_settings_v3', ${JSON.stringify(opts.settingsJson)});</script>`;
  } else if (opts.settings) {
    head += `<script>localStorage.setItem('np_settings_v3', ${JSON.stringify(JSON.stringify(opts.settings))});</script>`;
  }
  return `<!DOCTYPE html><html><head>${head}</head><body>${bundle.bodyInnerNoGame}</body></html>`;
}

/**
 * Create a jsdom window for the given bundle.
 * @param {ReturnType<typeof loadBundle>} bundle
 * @param {{settings?:object, settingsJson?:string, url?:string, beforeGameEval?:(win:any)=>void}} [opts]
 */
function createWindow(bundle, opts) {
  opts = opts || {};
  const dom = new JSDOM(buildTestHTML(bundle, opts), {
    url: opts.url || 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  if (opts.desktop) dom.window.__npForceDesktop = true;
  const win = dom.window;
  // Install the body markup (bundle stripped) so DOM queries resolve before eval.
  win.document.body.innerHTML = bundle.bodyMarkup;
  return { dom, win };
}

/**
 * Boot the game inside a window created by createWindow().
 * Listens for error/unhandledrejection BEFORE evaluating so boot-time failures
 * are captured deterministically instead of surfacing asynchronously.
 * @returns {{win:any, errs:string[], thrown:Error|null}}
 */
function bootGame(win, bundle, opts) {
  opts = opts || {};
  if (opts.desktop) win.__npForceDesktop = true;
  const errs = [];
  win.addEventListener('error', (e) => { errs.push(String(e.message || e)); }, true);
  win.addEventListener('unhandledrejection', (e) => { errs.push(String(e.reason || e)); }, true);
  let thrown = null;
  try {
    win.eval(STUBS);
    win.eval(bundle.platformScript);
    win.eval(CG_ADS);
    if (typeof opts.beforeGameEval === 'function') opts.beforeGameEval(win);
    win.eval(bundle.gameScript);
  } catch (e) {
    thrown = e;
  }
  return { win, errs, thrown };
}

/** Convenience: create + boot in one call. */
function boot(bundle, opts) {
  const { dom, win } = createWindow(bundle, opts);
  const res = bootGame(win, bundle, opts);
  res.dom = dom;
  return res;
}

/**
 * Drive exactly one game frame. The game loop re-queues itself through the rAF
 * stub, so calling this advances the simulation by one frame.
 *
 * The game loop derives dt from the timestamp it receives (`now - last`) and
 * seeds `last` from the real `performance.now()`. Passing a synthetic clock
 * that starts at 0 therefore hands the game an enormous negative delta followed
 * by a clamped +50 ms one, which trips slow-motion/hit-stop heuristics. Use
 * frameClock() for a timestamp base that is consistent with the game's own
 * notion of time.
 */
function tickGame(win, now) {
  const cbs = win.__npRAFCbs;
  const cb = cbs.shift();
  if (!cb) throw new Error('no rAF callback queued at t=' + now);
  cb(now);
}

/**
 * A monotonic frame clock aligned with the game's own time base.
 *
 * `performance.now()` inside jsdom keeps running during a test, and the game
 * seeds its `last` timestamp from it at boot, so a clock that starts at 0 (or
 * any fixed value) is *behind* the game — producing negative dt. Starting the
 * clock at the current performance.now() and increasing it by a fixed step
 * gives every frame exactly the intended dt.
 *
 * @returns {{next:(win:any, stepMs?:number)=>number, peek:()=>number, reset:()=>void}}
 */
function frameClock(stepMs, minStart) {
  const base = () => {
    let now = 0;
    try { now = Math.ceil(performance.now()); } catch (_) { now = 0; }
    // A window booted earlier in the same process already advanced its own
    // synthetic clock past performance.now(); start above it so dt is never
    // negative (which clamps to 3.0 and freezes the entry transition).
    return Number.isFinite(minStart) ? Math.max(now, Math.ceil(minStart)) : now;
  };
  let t = base();
  let step = stepMs || 16;
  return {
    next(win, override) {
      step = override || step;
      t += step;
      tickGame(win, t);
      return t;
    },
    /** Drive `count` frames at the clock's step. */
    run(win, count, override) {
      for (let i = 0; i < count; i++) this.next(win, override);
      return t;
    },
    peek() { return t; },
    reset() { t = base(); },
  };
}

/**
 * Drive `count` frames spaced `stepMs` apart. Returns the last timestamp.
 * When `startAt` is omitted the clock starts at performance.now(), which is the
 * only safe base for the game loop (see frameClock).
 */
function advanceFrames(win, count, stepMs, startAt) {
  let t = startAt;
  if (!Number.isFinite(t)) { try { t = Math.ceil(performance.now()); } catch (_) { t = 0; } }
  for (let i = 0; i < count; i++) { t += stepMs; tickGame(win, t); }
  return t;
}

/** Advance until the body reports a given state, or throw after maxFrames. */
function advanceUntilState(win, state, maxFrames, stepMs) {
  const frames = maxFrames || 120;
  const step = stepMs || 25;
  let t;
  try { t = Math.ceil(performance.now()); } catch (_) { t = 0; }
  for (let i = 0; i < frames; i++) {
    t += step;
    tickGame(win, t);
    if (win.document.body.dataset.state === state) return t;
  }
  throw new Error(`state "${state}" not reached in ${frames} frames (now "${win.document.body.dataset.state}")`);
}

module.exports = {
  REPO_ROOT,
  DEFAULT_HTML_PATH,
  STUBS,
  CG_ADS,
  GAME_TAG_OPEN,
  GAME_TAG_CLOSE,
  extractJS,
  loadBundle,
  buildTestHTML,
  createWindow,
  bootGame,
  boot,
  tickGame,
  frameClock,
  advanceFrames,
  advanceUntilState,
};
