// NEON PURGE — measurement core shared by scripts/bench.js (CLI) and the
// benchmark test. Each call boots the bundle in jsdom and measures:
//
//   W1  menu      — render-only frames at the main menu (no simulation)
//   W2  combat    — frames during a Hard Classic run with natural spawns
//   W3  lifespan  — repeated run start/stop cycles (memory stability)
//   C   domChurn  — deterministic per-frame DOM API op counts during combat
//
// All timing uses process.hrtime.bigint() around the rAF callback, i.e. it
// measures the real cost of one `loop()` iteration.
//
// HONEST SCOPE: jsdom does not paint, lay out, or composite. These numbers are
// headless proxies for logic + DOM-API cost, not browser FPS.

'use strict';

const { loadBundle, boot, tickGame } = require('./harness');

const DETERMINISTIC_PROBE_SEED = 20261210;
const DEFAULTS = {
  menuFrames: 300,
  combatFrames: 600,
  cycles: 15,
  warmupFrames: 60,
  stepMs: 16,
  // undefined = the platform PRNG (what a player gets). A number installs the
  // harness xorshift, which makes spawn schedules identical between repetitions
  // and between the two arms of an A/B — the only way to compare small effects
  // on a shared 2-core box without drowning in the ±12 % census noise.
  seed: undefined,
  startCombat: true,
  hard: true,
  deathFrames: 300,
};

function stats(samples) {
  const s = [...samples].sort((a, b) => a - b);
  if (s.length === 0) return { n: 0, mean: NaN, med: NaN, p95: NaN, p99: NaN, max: NaN, min: NaN };
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    n: s.length,
    mean: sum / s.length,
    med: s[Math.floor(s.length / 2)],
    p95: s[Math.floor(s.length * 0.95)],
    p99: s[Math.floor(s.length * 0.99)],
    max: s[s.length - 1],
    min: s[0],
  };
}

function click(el, what) {
  if (!el) throw new Error('click on missing element: ' + what);
  el.click();
}

/**
 * Start a Classic run. Picks Hard when opts.hard is true.
 * The menu -> playing transition is 1200 ms, driven by frame timestamps.
 */
function startClassicRun(win, opts, state) {
  const doc = win.document;
  click(doc.getElementById('startBtn'), '#startBtn');
  const diffBtns = doc.querySelectorAll('.dbtn');
  if (diffBtns.length === 0) throw new Error('no difficulty buttons');
  click(opts.hard ? doc.querySelector('.dbtn[data-d="2"]') : diffBtns[0], '.dbtn');
  click(doc.getElementById('diffOkBtn'), '#diffOkBtn');
  // 80 frames * 16 ms = 1280 ms > 1200 ms transition.
  for (let i = 0; i < 80; i++) { state.t += opts.stepMs; tickGame(win, state.t); }
  const st = win.__npQA ? win.__npQA.getState() : doc.body.dataset.state;
  if (st !== 'playing') throw new Error('failed to reach playing, state=' + st);
}

/**
 * Run one measurement pass. Returns a plain JSON-serialisable object.
 * @param {object} opts
 * @param {object} opts.bundle result of harness.loadBundle()
 * @param {object} [opts.opts] measurement options
 */
function measure(bundle, userOpts) {
  const opts = Object.assign({}, DEFAULTS, userOpts || {});
  const tBoot0 = process.hrtime.bigint();
  const res = boot(bundle, { seed: opts.seed });
  const tBoot1 = process.hrtime.bigint();

  if (res.thrown) throw new Error('BOOT THREW: ' + (res.thrown.stack || res.thrown));
  if (res.errs.length) throw new Error('BOOT ERRORS: ' + JSON.stringify(res.errs));

  const win = res.win;
  const doc = win.document;
  const bootMs = Number(tBoot1 - tBoot0) / 1e6;
  const qa = win.__npQA;
  const stateOf = () => (qa ? qa.getState() : doc.body.dataset.state);

  const state = { t: 0 };

  // Warm up the JIT with a few menu frames that are excluded from the sample.
  for (let i = 0; i < opts.warmupFrames; i++) { state.t += opts.stepMs; tickGame(win, state.t); }

  // ---- W1: menu (render-only) ----
  const menu = [];
  for (let i = 0; i < opts.menuFrames; i++) {
    state.t += opts.stepMs;
    const s = process.hrtime.bigint();
    tickGame(win, state.t);
    menu.push(Number(process.hrtime.bigint() - s) / 1e6);
  }

  const out = { bootMs, menu: stats(menu), menuFrames: menu.length };
  if (!opts.startCombat) {
    out.state = stateOf();
    try { win.close(); } catch (_) { /* noop */ }
    return out;
  }

  // ---- W2: combat ----
  startClassicRun(win, opts, state);
  const warm = Math.min(opts.warmupFrames, 40);
  for (let i = 0; i < warm; i++) { state.t += opts.stepMs; tickGame(win, state.t); }

  const combat = [];
  for (let i = 0; i < opts.combatFrames; i++) {
    state.t += opts.stepMs;
    const s = process.hrtime.bigint();
    tickGame(win, state.t);
    combat.push(Number(process.hrtime.bigint() - s) / 1e6);
  }
  out.combat = stats(combat);
  out.combatFrames = combat.length;
  out.combatOver16 = combat.filter((v) => v > 16.67).length;
  out.combatState = stateOf();
  const counts = (qa && typeof qa.getCounts === 'function') ? qa.getCounts() : null;
  if (counts) out.counts = counts;

  // ---- W3: sustained run cycles (memory stability) ----
  // Timed section is the run-start path only (menu -> playing transition and
  // first frames), so the metric reflects startup cost, not frame count.
  const cycles = [];
  const heapAfter = [];
  for (let c = 0; c < opts.cycles; c++) {
    win.backToMenu();
    for (let i = 0; i < 80; i++) { state.t += opts.stepMs; tickGame(win, state.t); }
    const c0 = process.hrtime.bigint();
    startClassicRun(win, opts, state);
    cycles.push(Number(process.hrtime.bigint() - c0) / 1e6);
    for (let i = 0; i < 40; i++) { state.t += opts.stepMs; tickGame(win, state.t); }
    heapAfter.push(process.memoryUsage().heapUsed);
  }
  out.cycles = stats(cycles);
  out.cycleCount = cycles.length;
  out.heapGrowthMB = (heapAfter[heapAfter.length - 1] - heapAfter[0]) / 1048576;

  // ---- W4: death screen ----
  // The player rests on the summary screen for a long time in practice; this
  // workload measures the frames the engine still renders there.
  if (win.__npQA && win.__npQA.getPlayer) {
    const p = win.__npQA.getPlayer();
    // hp=0 alone does not transition to 'dead' — damagePlayer() owns that
    // edge. Apply a lethal hit through the same guard the enemies use.
    if (p) p.hp = 0.01;
    if (win.__npQA.finishPlayer) win.__npQA.finishPlayer();
    for (let i = 0; i < 20; i++) { state.t += opts.stepMs; tickGame(win, state.t); }
  }
  if (stateOf() === 'dead') {
    const dead = [];
    for (let i = 0; i < opts.deathFrames; i++) {
      state.t += opts.stepMs;
      const s = process.hrtime.bigint();
      tickGame(win, state.t);
      dead.push(Number(process.hrtime.bigint() - s) / 1e6);
    }
    out.death = stats(dead);
    out.deathState = stateOf();
  }
  out.finalState = stateOf();
  const mem = process.memoryUsage();
  out.heapUsedMB = mem.heapUsed / 1048576;
  out.rssMB = mem.rss / 1048576;

  try { win.close(); } catch (_) { /* noop */ }
  return out;
}

/**
 * Count DOM API operations per frame during combat. The probe uses
 * DETERMINISTIC_PROBE_SEED by default; pass `seed: false` to opt out explicitly.
 * The counts measure the work the engine is asked to do, not timing noise.
 */
function measureDomChurn(bundle, userOpts) {
  const opts = Object.assign({}, DEFAULTS, { combatFrames: 180 }, userOpts || {});
  const { createWindow, bootGame } = require('./harness');
  const seed = opts.seed === false || (opts.seed !== undefined && !Number.isFinite(opts.seed))
    ? undefined
    : (opts.seed === undefined ? DETERMINISTIC_PROBE_SEED : opts.seed);
  const { win: _w, dom } = createWindow(bundle, seed === undefined ? undefined : { seed });
  const win = _w;
  const C = { getElementById: 0, querySelector: 0, querySelectorAll: 0, classList: 0, attributes: 0, styleWrites: 0 };

  const D = win.Document.prototype;
  const EP = win.Element.prototype;
  const DT = win.DOMTokenList.prototype;

  const origGid = D.getElementById;
  D.getElementById = function (id) { C.getElementById++; return origGid.call(this, id); };
  const origQsD = D.querySelector;
  D.querySelector = function (s) { C.querySelector++; return origQsD.call(this, s); };
  const origQsE = EP.querySelector;
  EP.querySelector = function (s) { C.querySelector++; return origQsE.call(this, s); };
  const origQsaE = EP.querySelectorAll;
  EP.querySelectorAll = function (s) { C.querySelectorAll++; return origQsaE.call(this, s); };
  for (const m of ['add', 'remove', 'toggle', 'contains']) {
    const o = DT[m];
    DT[m] = function () { C.classList++; return o.apply(this, arguments); };
  }
  for (const m of ['setAttribute', 'removeAttribute']) {
    const o = EP[m];
    EP[m] = function () { C.attributes++; return o.apply(this, arguments); };
  }

  const res = bootGame(win, bundle);
  if (res.thrown) throw new Error('BOOT THREW: ' + (res.thrown.stack || res.thrown));

  const doc = win.document;
  const state = { t: 0 };
  for (let i = 0; i < 80; i++) { state.t += 16; tickGame(win, state.t); }

  // Instrument inline style/text writes on each HUD root AND every existing
  // descendant. The old ID-only list missed the hot cooldown children (.cd/.kb
  // and .mCd/.mLetter), understating per-frame HUD churn while updateHUD wrote
  // directly to those nodes. The HUD subtree is static during this measurement;
  // dedupe overlapping roots so one node is counted only once.
  const HUD_IDS = ['score', 'wave', 'timer', 'waveTimer', 'lvl', 'gold', 'materialsHud', 'weaponCD',
    'hpFill', 'shieldFill', 'mpFill', 'xpFill', 'comboWidget', 'comboTxt', 'comboFill',
    'sk0', 'sk1', 'sk2', 'sk3', 'sk4', 'mDash', 'mSkill1', 'mSkill2', 'mSkill3', 'mSkill4', 'mSkill5',
    'dpsMeter', 'killCount', 'phase', 'hud', 'bars', 'weapon', 'skills', 'hints', 'minimap', 'mobileUI'];
  const STYLE_PROPS = ['width', 'height', 'background', 'color', 'transform', 'clipPath', 'webkitClipPath',
    'display', 'opacity', 'pointerEvents', 'borderColor', 'filter', 'left', 'top', 'textShadow'];
  const roots = new Set(HUD_IDS.map((id) => doc.getElementById(id)).filter(Boolean));
  const nested = new Set();
  for (const root of roots) {
    for (const child of origQsaE.call(root, '*')) nested.add(child);
  }
  const seen = new Set([...roots, ...nested]);
  const trackedNestedHudNodes = nested.size;
  for (const el of seen) {
    const st = el.style;
    for (const prop of STYLE_PROPS) {
      let cur = st[prop];
      Object.defineProperty(st, prop, {
        configurable: true,
        get() { return cur; },
        set(v) { C.styleWrites++; cur = v; },
      });
    }
    let txt = el.textContent;
    Object.defineProperty(el, 'textContent', {
      configurable: true,
      get() { return txt; },
      set(v) { C.styleWrites++; txt = v; },
    });
  }

  startClassicRun(win, opts, state);
  // Warm-up excluded from the per-frame average.
  for (let i = 0; i < 40; i++) { state.t += 16; tickGame(win, state.t); }

  for (const k of Object.keys(C)) C[k] = 0;
  const frames = opts.combatFrames;
  for (let i = 0; i < frames; i++) { state.t += 16; tickGame(win, state.t); }

  const perFrame = {};
  for (const k of Object.keys(C)) perFrame[k] = C[k] / frames;
  perFrame.total = Object.keys(C).reduce((a, k) => a + C[k], 0) / frames;
  // The window is intentionally NOT closed: a pending music promise can resolve
  // after teardown and touch document.*, which would surface as an unhandled
  // rejection. The process exits right after the measurement anyway.
  return {
    perFrame,
    frames,
    trackedNestedHudNodes,
    counts: (win.__npQA && win.__npQA.getCounts) ? win.__npQA.getCounts() : null,
  };
}

/**
 * Count CANVAS draw operations per frame, per canvas element.
 *
 * WHY THIS EXISTS. jsdom never paints, so every canvas call in the game is a
 * noop and frame-time benchmarks are blind to the renderer. But a browser is
 * not: path ops, gradients, shadowBlur and text draws are exactly what makes a
 * frame slow there. This probe (see harness STUBS) tallies those calls, which
 * turns "the background issues 3 gradients + 39 strokes with a 10px shadow
 * blur every single frame" into a number that is deterministic and comparable
 * across commits — no timing noise at all.
 *
 * @param {object} bundle result of harness.loadBundle()
 * @param {object} [userOpts] {menuFrames, combatFrames, stepMs, warmupFrames}
 * @returns {{menu:object, combat:object, frames:object, canvasAllocations:object}}
 */
function measureCanvasOps(bundle, userOpts) {
  const opts = Object.assign({}, DEFAULTS, { menuFrames: 200, combatFrames: 200 }, userOpts || {});
  const { createWindow, bootGame } = require('./harness');
  // Auto-fire + a ramp-up phase: the measured window must contain bullets,
  // trails, particles, glow blits and a real enemy census, otherwise the
  // counters describe an idle arena instead of a combat frame. (opts.settings
  // lets a caller override; pass {} for the game's own defaults.)
  // Fixed PRNG seed: the entity census (and therefore the op counts) must be
  // identical between runs, or the gate measures spawn luck instead of code.
  // Verified behaviour, measured rather than assumed: the seed makes the COMBAT
  // counters bit-reproducible (two runs of the same file agreed to 3 decimals on
  // every bucket), while the MENU counters still drift 0.1-1.1 % because the sky
  // transition advances on wall-clock elapsed time and its every-3rd-frame
  // refresh therefore lands at a different phase. The gate keeps per-bucket
  // slack for exactly that reason — it is not tolerance for sloppiness.
  //
  // The seed has to be on the window before bootGame() evaluates the stub, because
  // that is where the PRNG is installed; createWindow() is the step that can do it,
  // so seeding travels as an option rather than as an assignment after the fact.
  // opts.seed === false, or a non-finite value (NaN from a missing --seed), means
  // "no seeding": the platform PRNG stays in place. It must NOT arrive as a number,
  // because the stub's (NaN >>> 0) || 1 would quietly install seed 1 — which is what
  // happened before check 71, while the report still claimed seed: null.
  const seed = opts.seed === false || (opts.seed !== undefined && !Number.isFinite(opts.seed))
    ? undefined
    : (opts.seed === undefined ? DETERMINISTIC_PROBE_SEED : opts.seed);
  const bootWindowOpts = {
    settings: Object.assign({ autoFire: true, musicWanted: false }, opts.settings || {}),
    seed: opts.seed === false ? undefined : seed,
  };
  const { win } = createWindow(bundle, bootWindowOpts);
  win.__npProbeCanvas = true;

  const KEYS = ['path', 'draw', 'text', 'state', 'transform', 'gradient', 'dash', 'imageData',
    'style', 'shadowOn', 'blit', 'other', 'total'];

  const shimOpts = {};
  if (opts.weather) {
    // Works against commits that predate the __npQA.setWeather hook: the shim is
    // appended inside the IIFE, so both arms get the same pinned workload.
    const i = bundle.gameScript.lastIndexOf('})();');
    if (i >= 0) {
      shimOpts.gameScript = bundle.gameScript.slice(0, i) +
        'window.__npPinWeather=function(w){weather=w;_prevWeather=w;weatherTimer=Infinity;};' +
        bundle.gameScript.slice(i);
    }
  }
  const res = bootGame(win, bundle, shimOpts);
  if (res.thrown) throw new Error('BOOT THREW: ' + (res.thrown.stack || res.thrown));
  if (res.errs.length) throw new Error('BOOT ERRORS: ' + JSON.stringify(res.errs));

  // Count offscreen canvas allocations: the glow cache creating one per frame
  // is the classic way a "cached" sprite sheet quietly stops being cached.
  let allocs = 0;
  const doc = win.document;
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = function (tag) { if (String(tag).toLowerCase() === 'canvas') allocs++; return origCreate.apply(null, arguments); };

  const snapshot = () => {
    const out = {};
    const ops = win.__npCanvasOps;
    for (const label of ops.__all) out[label] = Object.assign({}, ops[label]);
    out.__allocs = allocs;
    return out;
  };
  const totalOf = (d) => {
    const t = {};
    for (const k of KEYS) t[k] = 0;
    for (const label of Object.keys(d)) {
      if (label === '__allocs') { t.__allocs = d[label]; continue; }
      for (const k of KEYS) t[k] += d[label][k] || 0;
    }
    return t;
  };
  const perFrame = (totals, frames) => {
    const out = {};
    for (const k of KEYS) out[k] = (totals[k] || 0) / frames;
    out.__allocs = (totals.__allocs || 0) / frames;
    return out;
  };
  // Reset every tally, run `frames` frames, read the tallies back. The probe
  // zeroes counters in place, so what comes out IS the work of those frames.
  const window_ = (frames, drive) => {
    win.__npCanvasOpsReset();
    allocs = 0;
    drive(frames);
    const d = snapshot();
    return { byCanvas: d, total: perFrame(totalOf(d), frames) };
  };

  // Auto-fire earns XP, and an open level-up panel PAUSES the simulation (update()
  // only runs while state==='playing'). Leaving it open would measure a frozen
  // scene instead of a combat frame, so every level-up is dismissed through the
  // real card click path, exactly as a player would.
  const dismissLevelUp = () => {
    const st = win.__npQA ? win.__npQA.getState() : doc.body.dataset.state;
    if (st !== 'levelup') return;
    const c = doc.querySelector('#cards .card');
    if (c) c.click();
  };
  const drive = (n) => { for (let i = 0; i < n; i++) { state.t += opts.stepMs; tickGame(win, state.t); dismissLevelUp(); } };

  const state = { t: 0 };
  for (let i = 0; i < opts.warmupFrames; i++) { state.t += opts.stepMs; tickGame(win, state.t); }

  const menu = window_(opts.menuFrames, (n) => {
    for (let i = 0; i < n; i++) { state.t += opts.stepMs; tickGame(win, state.t); }
  });

  startClassicRun(win, opts, state);
  // Pin the weather for the whole ramp + measured window when asked: rain alone
  // is ~400 canvas ops/frame, so an unpinned window would measure which weather
  // the seed rolled rather than what the renderer costs.
  // Start object-allocation counting before any frame is driven: the counters are
  // lazily enabled by __npPoolStats(), so reading them only at the end would report
  // zeros for the whole measured pass (that is exactly what the first version did).
  if (typeof win.__npPoolStatsReset === 'function') win.__npPoolStatsReset();
  const pin = () => {
    if (!opts.weather) return;
    if (win.__npQA && win.__npQA.setWeather) { win.__npQA.setWeather(opts.weather); return; }
    if (typeof win.__npPinWeather === 'function') win.__npPinWeather(opts.weather);
  };
  pin();
  if (opts.rampFrames) drive(opts.rampFrames);
  pin();

  const combat = window_(opts.combatFrames, (n) => { drive(n); });
  combat.byCanvas.__state = win.__npQA ? win.__npQA.getState() : doc.body.dataset.state;
  combat.counts = win.__npQA && win.__npQA.getCounts ? win.__npQA.getCounts() : null;

  // The window is intentionally NOT closed: a pending music promise can resolve
  // after teardown and touch document.* (see measureDomChurn). The process
  // exits right after the measurement anyway.
  // Object-allocation counters (see __npPoolStats in src/06). Reported with the draw
  // calls because they answer the other half of the pooling claim: jsdom timing cannot
  // resolve a few thousand short-lived objects per run, a counter can. Null when the
  // bundle predates the hook, so comparing against an old commit stays honest.
  const poolStats = typeof win.__npPoolStats === 'function' ? win.__npPoolStats() : null;
  return { menu, combat, frames: { menu: opts.menuFrames, combat: opts.combatFrames }, poolStats };
}

function qa(win) { return win.__npQA; }

module.exports = { DEFAULTS, DETERMINISTIC_PROBE_SEED, stats, measure, measureDomChurn, measureCanvasOps, startClassicRun };
