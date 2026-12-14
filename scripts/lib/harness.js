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
  //
  // CANVAS-OP PROBE (set window.__npProbeCanvas = true before the game boots):
  // instead of one shared noop proxy, every getContext() call returns its own
  // recorder and the ops are tallied per canvas into window.__npCanvasOps.
  // Counting draw calls is the only way to measure the renderer's real cost
  // headlessly: jsdom never paints, but path ops / gradients / shadowBlur /
  // fillText are exactly what makes a frame expensive in a browser. The probe
  // is opt-in because it adds per-call overhead to every other suite.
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
    const PATH_OPS={beginPath:1,closePath:1,moveTo:1,lineTo:1,arc:1,arcTo:1,ellipse:1,rect:1,
      quadraticCurveTo:1,bezierCurveTo:1};
    const DRAW_OPS={fill:1,stroke:1,fillRect:1,strokeRect:1,clearRect:1,drawImage:1,clip:1};
    const TEXT_OPS={fillText:1,strokeText:1};
    const STATE_OPS={save:1,restore:1};
    const TRANSFORM_OPS={translate:1,rotate:1,scale:1,transform:1,setTransform:1,resetTransform:1};
    const GRADIENT_OPS={createLinearGradient:1,createRadialGradient:1,createConicGradient:1,createPattern:1};
    const DASH_OPS={setLineDash:1,getLineDash:1};
    const IMAGE_DATA_OPS={getImageData:1,putImageData:1,createImageData:1};
    // Style/attribute assignments are counted through the proxy's set trap.
    const STYLE_PROPS={fillStyle:1,strokeStyle:1,lineWidth:1,globalAlpha:1,globalCompositeOperation:1,
      shadowBlur:1,shadowColor:1,shadowOffsetX:1,shadowOffsetY:1,lineCap:1,lineJoin:1,font:1,filter:1,
      textAlign:1,textBaseline:1,miterLimit:1,imageSmoothingEnabled:1,lineDashOffset:1};
    const MISC_METHODS={isPointInPath:1,isPointInStroke:1,drawFocusIfNeeded:1,
      getContextAttributes:1,getTransform:1};
    function newCounts(){
      return {path:0,draw:0,text:0,state:0,transform:0,gradient:0,dash:0,imageData:0,style:0,
        shadowOn:0,blit:0,other:0,total:0};
    }
    // A browser hands back the SAME context object for repeated getContext()
    // calls on one element, and game code may hang properties on it. Cache per
    // element so the probe does not change that contract.
    const ctxCache=new WeakMap();
    function makeRecordingCtx(canvas){
      const hit=ctxCache.get(canvas);
      if(hit)return hit;
      const label=(canvas&&canvas.id)||'offscreen';
      const ops=window.__npCanvasOps;
      let counts=ops[label];
      if(!counts){counts=newCounts();ops[label]=counts;ops.__all.push(label);}
      const record=(c)=>{c.total++;};
      const target={__npProbeLabel:label};
      const gradFactory=function(){counts.gradient++;counts.total++;return gradientStub;};
      const gradFns={createLinearGradient:gradFactory,createRadialGradient:gradFactory,
        createConicGradient:gradFactory,createPattern:gradFactory};
      // Opt-in STATE TRACE (window.__npTraceCtx = true before boot): records the
      // ORDER of state writes and the transform/geometry calls that consume them, so a
      // test can assert what a draw call actually inherited instead of only how many
      // calls ran. The op counters are blind to this: restoring a property costs the
      // same op either way, only the VALUE carried into the next draw differs.
      const TRACE=()=>window.__npTraceCtx===true;
      const trace=window.__npCtxLog=(window.__npCtxLog||[]);
      const TRACE_SETS={fillStyle:1,strokeStyle:1,lineWidth:1,globalAlpha:1,globalCompositeOperation:1,
        shadowBlur:1,shadowColor:1,lineCap:1,lineJoin:1,font:1,textAlign:1,textBaseline:1};
      const TRACE_CALLS={translate:1,rotate:1,scale:1,setTransform:1,save:1,restore:1,stroke:1,fill:1,
        fillRect:1,strokeRect:1,arc:1,moveTo:1,lineTo:1,beginPath:1,ellipse:1};
      const proxy=new Proxy(target,{
        get:function(t,k){
          if(k==='then')return undefined;
          if(k==='canvas')return canvas;
          if(typeof k!=='string')return t[k];
          if(PATH_OPS[k])return function(){counts.path++;record(counts);if(TRACE()&&TRACE_CALLS[k]&&trace.length<200000)trace.push({op:k,args:Array.prototype.slice.call(arguments)});};
          if(TEXT_OPS[k])return function(){counts.text++;counts.draw++;record(counts);};
          if(DRAW_OPS[k])return function(){counts.draw++;if(k==='drawImage')counts.blit++;record(counts);if(TRACE()&&TRACE_CALLS[k]&&trace.length<200000)trace.push({op:k,args:Array.prototype.slice.call(arguments)});};
          if(STATE_OPS[k])return function(){counts.state++;record(counts);if(TRACE()&&trace.length<200000)trace.push({op:k,args:[]});};
          if(TRANSFORM_OPS[k])return function(){counts.transform++;record(counts);if(TRACE()&&trace.length<200000)trace.push({op:k,args:Array.prototype.slice.call(arguments)});};
          if(gradFns[k])return gradFns[k];
          if(DASH_OPS[k])return function(){counts.dash++;record(counts);return k==='getLineDash'?[]:undefined;};
          if(IMAGE_DATA_OPS[k])return function(){counts.imageData++;record(counts);return undefined;};
          if(MISC_METHODS[k])return function(){counts.other++;record(counts);return undefined;};
          if(STYLE_PROPS[k])return t[k];
          return noop;
        },
        set:function(t,k,v){
          if(typeof k==='string'&&STYLE_PROPS[k]){
            counts.style++;record(counts);
            if(k==='shadowBlur'&&Number(v)>0)counts.shadowOn++;
            if(TRACE()&&TRACE_SETS[k]&&trace.length<200000)trace.push({op:'set',key:k,value:v});
          }
          t[k]=v;return true;
        }
      });
      ctxCache.set(canvas,proxy);
      return proxy;
    }
    // jsdom's prototype getter is non-writable; use defineProperty to force the stub.
    Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{
      value:function(type){
        if(type==='webgl'||type==='webgl2') return ctxProxy;
        if(type!=='2d') return null;
        if(window.__npProbeCanvas) return makeRecordingCtx(this);
        return ctxProxy;
      },
      configurable:true,writable:true
    });
  }
  // Deterministic PRNG for reproducible measurement (opt-in): set
  // window.__npSeedRandom to a number before the game boots. The game's spawn
  // timers, elite rolls and particle offsets all read Math.random, so without
  // this two runs of the SAME file differ in entity counts - which is why the
  // old headless benchmarks could only report a ±12 % noise floor. Seeding
  // makes spawn schedules identical across arms, so both the exact canvas-op
  // counters and the timings become comparable rep for rep.
  if(typeof window.__npSeedRandom==='number'){
    let s=(window.__npSeedRandom>>>0)||1;
    window.Math.random=function(){
      s^=s<<13; s>>>=0; s^=s>>>17; s^=s<<5; s>>>=0;
      return s/4294967296;
    };
  }
  // Canvas-op tally (only filled when window.__npProbeCanvas is set). Kept on the
  // window so the Node side can read it back after a measurement pass.
  window.__npCanvasOps={__all:[]};
  // Zero every tally in place. The recorder closures hold a reference to the
  // counter object, so the keys must survive — only the numbers are reset.
  window.__npCanvasOpsReset=function(){
    const o=window.__npCanvasOps;
    for(const k of o.__all){
      const c=o[k];
      if(!c)continue;
      for(const f of Object.keys(c))c[f]=0;
    }
    if(o.__allocsCounter)o.__allocsCounter.v=0;
  };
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
    Object.defineProperty(HTMLMediaElement.prototype,'pause',{value:noop,configurable:true,writable:true});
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
 * @param {{settings?:object, settingsJson?:string, url?:string, seed?:number, beforeGameEval?:(win:any)=>void}} [opts]
 */
function createWindow(bundle, opts) {
  opts = opts || {};
  const dom = new JSDOM(buildTestHTML(bundle, opts), {
    url: opts.url || 'http://localhost/',
    runScripts: 'dangerously',
    // pretendToBeVisual DOES look removable — it doubles JSDOM construction cost
    // (22 ms vs 11 ms for a body this size) and the harness replaces
    // requestAnimationFrame with its own stub anyway. It is NOT removable: the
    // bundle only queues its first frame callback once jsdom's visual mode has
    // settled, and with this flag off every tickGame() throws "no rAF callback
    // queued". Measured and reverted; the boot cost stays.
    pretendToBeVisual: true,
  });
  if (opts.desktop) dom.window.__npForceDesktop = true;
  // Must be on the window BEFORE the stub script runs: the stub installs the
  // deterministic PRNG at that point, and the game's own random consumers
  // (spawn rolls, particle jitter) are seeded from then on.
  // Number.isFinite, not just !== undefined: a NaN reaching here would install
  // (NaN >>> 0) || 1 === 1 inside the stub, i.e. a hidden fixed stream.
  if (Number.isFinite(opts.seed)) dom.window.__npSeedRandom = opts.seed;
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
    // loadBundle strips the HTML wrapper before eval, so gameScript is already
    // the IIFE body. Appending to a last "})();" is unsafe: that token may close
    // a nested expression (or occur inside an arrow callback after minification),
    // corrupting syntax or placing the hook in the wrong scope. Modern bundles
    // expose __npQA.setWeather; older frozen benchmark bundles get a legacy pin
    // hook at the end of the body. Never patch shipped HTML.
    const script = opts.gameScript || bundle.gameScript;
    const hasWeatherQaHook = /\bsetWeather\s*(?:\(|:)/.test(script);
    const SHIM = 'window.__npPinWeather=';
    const gameScript = script.indexOf(SHIM) >= 0 || hasWeatherQaHook
      ? script
      : script + '\n' + SHIM + 'function(w){weather=w;_prevWeather=w;weatherTimer=Infinity;};';
    win.eval(gameScript);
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
