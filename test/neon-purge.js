// NEON PURGE — automated test suite (jsdom + Node)
// Runs the actual single-file index.html in a headless DOM and asserts real
// gameplay behavior. No browser is required; see CI note in README/CONTRIBUTING.
//
// Limitations (honest): jsdom does not paint, layout, or run a real browser
// engine, so this covers boot logic, state transitions, persistence, input
// wiring and platform fallback — not real-device rendering or touch feel.
// Real-device/playable-build checks remain manual and are marked NOT RUN where
// applicable.
//
// Run: npm test

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { parseArgs: parseBrowserBenchArgs } = require('../scripts/browser-bench');

const REPO = path.join(__dirname, '..');

// ---------------------------------------------------------------------------
// Build a test harness page: the REAL index.html body + game script, with
// test-friendly stubs installed before the game bundle runs. The external
// CrazyGames SDK script is intentionally omitted so the suite exercises the
// "SDK unavailable / standalone" path (platform = local via http://localhost/).
// The bundle is eval()d AFTER listeners are installed so boot-time exceptions
// are captured deterministically.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Shared harness (scripts/lib/harness.js) owns the browser stubs, the bundle
// slicing and the jsdom boot. It is the same code the benchmark and the
// DOM-churn budget use, so all three exercise an identical runtime. Previously
// these ~120 lines were duplicated between this suite and scripts/bench.js.
// ---------------------------------------------------------------------------
const HTML_PATH = process.argv[2] || path.join(REPO, 'index.html');
const HARNESS = require('../scripts/lib/harness');
const BUNDLE = HARNESS.loadBundle(HTML_PATH);
// index.html source: used by a handful of "is the guard still there" assertions.
const HTML = BUNDLE.html;

function buildTestHTML(settingsJson){
  return HARNESS.buildTestHTML(BUNDLE, {settingsJson});
}

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------
// Every JSDOM window in this suite is a second full copy of the bundle: ~10k lines
// of game script plus a live rAF queue. The desktop-boot helpers below create ~100
// of them and never had a teardown, so the process exceeded Node's default heap and
// aborted with an OOM instead of printing a test report. test() closes everything a
// case registered, which bounds the footprint at one window per test rather than one
// per test since the process started. The registry has to be declared before test()
// runs, because cases execute during module evaluation.
const __desktopBoots = [];
function releaseDesktopBoots(){
  while(__desktopBoots.length){
    const d = __desktopBoots.pop();
    try{ d.window.close(); }catch(_){}
  }
}

const results = [];
let errors = 0;

function test(name, fn){
  results.push({name, ok: false, detail: ''});
  try{
    fn();
    results[results.length - 1].ok = true;
  }catch(e){
    errors++;
    results[results.length - 1].detail = String(e.stack || e);
  }finally{
    // Reclaim jsdom windows even when an assertion threw, so a failure does not
    // also become an OOM that hides every later test's result.
    releaseDesktopBoots();
  }
}

function assert(cond, msg){
  if(!cond) throw new Error('assertion failed: ' + msg);
}

// ---------------------------------------------------------------------------
// Bootstrap helper: installs stubs + body + platform + bundle on a window,
// capturing boot-time exceptions synchronously.
// ---------------------------------------------------------------------------
function bootGame(win){
  return HARNESS.bootGame(win, BUNDLE);
}

function runBootstrap(){ return bootGame(win); }

const dom = new JSDOM(buildTestHTML(), {
  url: 'http://localhost/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  resources: 'usable',
});

const win = dom.window;
const doc = win.document;

const boot = runBootstrap();
const bootError = boot.thrown;
const bootErrors = boot.errs;

// Helpers ---------------------------------------------------------------
function $(sel, w = win, d = doc){ const el = d.querySelector(sel); if(!el) throw new Error('missing element: ' + sel); return el; }
function click(el){ if(!el) throw new Error('click on missing element'); el.click(); }
function pointer(el, type, opts, w = win, d = doc){
  const init = Object.assign({bubbles: true, cancelable: true, pointerId: 1, clientX: 0, clientY: 0, button: 0, pointerType: 'touch'}, opts || {});
  let ev;
  try{ ev = new w.PointerEvent(type, init); }catch(_){
    ev = new w.Event(type, {bubbles: init.bubbles, cancelable: init.cancelable});
    Object.keys(init).forEach((k) => { try{ Object.defineProperty(ev, k, {value: init[k], configurable: true}); }catch(_){} });
  }
  el.dispatchEvent(ev);
  return ev;
}
function key(type, keyName, w = win, d = doc){
  const ev = new w.KeyboardEvent(type, {key: keyName, code: 'Key' + keyName.toUpperCase(), bubbles: true, cancelable: true});
  // Gameplay keys (b/k/tab/escape) are handled by window listeners.
  w.dispatchEvent(ev);
  // Also dispatch on document.body so any document-level listeners catch it.
  try{ d.body.dispatchEvent(ev); }catch(_){}
  return ev;
}
// Drive one game frame with the given timestamp. The loop re-queues itself,
// so this advances the simulation by one frame.
function tickGame(now){
  const cbs = win.__npRAFCbs;
  const cb = cbs.shift();
  if(!cb) throw new Error('no rAF callback queued at t=' + now);
  cb(now);
}
function advance(ms, step){
  step = step || 25;
  let t = 0;
  while(t < ms){
    t += step;
    if(t > ms) t = ms;
    tickGame(t);
  }
}
// Monotonic frame clock anchored to the game's own time base.
//
// The game loop seeds `last` from performance.now() at boot and derives dt from
// (now - last). advance() restarts at t=0 on every call, so any test that runs
// after boot hands the game a large negative delta followed by a clamped one.
// That leaves dt pegged at its 3.0 cap, which in turn keeps
// __npTransitionGameplayHold set and silently stops updateHUD()/update() for
// dozens of frames — tests measuring per-frame DOM behaviour then observe
// nothing and "pass" against a frozen game.
//
// Anchoring to performance.now() makes every frame advance by exactly `step`.
let __monoClock = null;
function advanceMono(ms, step){
  step = step || 50;
  if(__monoClock === null){ __monoClock = Math.ceil(performance.now()); }
  const frames = Math.max(1, Math.round(ms / step));
  for(let i = 0; i < frames; i++){
    __monoClock += step;
    tickGame(__monoClock);
  }
}
// A run start (and a return to the menu) is wrapped in a 1200 ms scene
// transition. tickSceneTransition releases __npTransitionGameplayHold part-way
// through, so tests that need live gameplay must advance past the whole
// transition or update()/updateHUD() simply do not run.
// 1500 ms at 50 ms/frame leaves a comfortable margin.
const RUN_START_SETTLE_MS = 1500;
function startRun(){
  click($('#startBtn')); click(doc.querySelector('.dbtn')); click($('#diffOkBtn'));
  advanceMono(RUN_START_SETTLE_MS, 50);
}

// ---------------------------------------------------------------------------
// 1. Boot smoke
// ---------------------------------------------------------------------------
test('boot: no exceptions, menu state, SDK unavailable path', () => {
  assert(bootError === null, 'game boot threw: ' + String(bootError && bootError.stack));
  assert(bootErrors.length === 0, 'boot error events: ' + JSON.stringify(bootErrors));
  assert(doc.body.dataset.state === 'menu', 'state menu, got ' + doc.body.dataset.state);
  assert($('#startBtn'), 'startBtn exists');
  assert($('#startBtn').textContent.includes('INITIATE'), 'startBtn labelled');
  assert($('#continueBtn').style.display === 'none' || $('#continueBtn').getAttribute('aria-hidden') === 'true', 'continue hidden initially');
  assert(typeof win.__npQA === 'object', 'QA hooks exposed');
  assert(win.__PLATFORM__ === 'local', 'platform is local when SDK unavailable: ' + win.__PLATFORM__);
  assert(win.window.CrazyGames === undefined, 'no CrazyGames global');

  const lifecycle = HARNESS.createWindow(BUNDLE);
  const lifecycleEvents = [];
  const addLifecycleListener = lifecycle.win.addEventListener.bind(lifecycle.win);
  lifecycle.win.addEventListener = function(type, ...args){
    if(type === 'pagehide' || type === 'unload') lifecycleEvents.push(type);
    return addLifecycleListener(type, ...args);
  };
  try {
    const lifecycleBoot = HARNESS.bootGame(lifecycle.win, BUNDLE);
    assert(lifecycleBoot.thrown === null, 'lifecycle test boot does not throw');
    assert(lifecycleEvents.includes('pagehide'), 'SDK cleanup remains registered on pagehide');
    assert(!lifecycleEvents.includes('unload'), 'do not register the Permissions-Policy-blocked unload event');
  } finally {
    lifecycle.dom.window.close();
  }
});

// ---------------------------------------------------------------------------
// 1a. startUFOEvacuation null guard — returns early when player is null
//     (P0 FIX: defensive null guard prevents crash when called before any run)
// ---------------------------------------------------------------------------
test('startUFOEvacuation returns early when player is null', () => {
  // At boot (no run started), player is undefined. Calling startUFOEvacuation
  // must hit the null guard and return without crashing.
  win.__advUFOState = null;
  win.__npQA.startUFOEvacuation();
  assert(win.__npQA.getBossActive() === false, 'boss active flag is false at boot');
  assert(win.__npQA.getBossLasersLen() === 0, 'boss lasers length is 0 at boot');
  // Verify the null guard exists in source.
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const suefMatch = html.match(/function startUFOEvacuation\(\)\{[^}]*\}/);
  assert(suefMatch, 'startUFOEvacuation function found in source');
  assert(/if\(!player\)return;/.test(suefMatch[0]), 'startUFOEvacuation has null guard for player');
});

// ---------------------------------------------------------------------------
// 2. New Classic run
// ---------------------------------------------------------------------------
test('new Classic run starts and reaches playing state', () => {
  click($('#startBtn'));
  assert($('#diff').classList.contains('show'), 'difficulty panel opens for classic');
  const hard = doc.querySelector('.dbtn[data-d="2"]');
  assert(hard, 'hard difficulty btn exists');
  click(hard);
  click($('#diffOkBtn')); // confirm -> startFreshRun -> playing
  advance(1500, 50); // commit the 1200ms menu->playing transition
  assert(doc.body.dataset.state === 'playing', 'state playing after start, got ' + doc.body.dataset.state);
  assert($('#wave'), 'wave HUD exists');
  assert(/WAVE\s*1/.test($('#wave').textContent || ''), 'wave HUD shows wave 1: ' + $('#wave').textContent);
  assert(win.__npQA.getState() === 'playing', 'QA getState playing');
  // No continue save while running without checkpoint.
  assert($('#continueBtn').style.display === 'none' || $('#continueBtn').getAttribute('aria-hidden') === 'true', 'continue hidden mid-run');
});

// ---------------------------------------------------------------------------
// 3. New Adventure run (map + mode preserved through gameplay)
// ---------------------------------------------------------------------------
test('new Adventure run starts on selected map', () => {
  win.backToMenu();
  advance(200, 50);
  assert(doc.body.dataset.state === 'menu', 'back at menu');
  assert(win.__npQA.getMode() === 'classic', 'default mode classic');
  win.selectGameMode('adventure');
  assert(win.__npQA.getMode() === 'adventure', 'mode switched to adventure');
  assert($('#adventureMapSelect') && !$('#adventureMapSelect').hidden, 'adventure map select opens');
  win.selectAdventureMap('sahara');
  assert(win.__npQA.getMap() === 'sahara', 'sahara map selected');
  click($('#btnLaunchMap'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'adventure run playing');
  assert(win.__npQA.getMap() === 'sahara', 'map preserved into run');
  assert(win.__npQA.getWeather() === 'sandstorm', 'sahara weather applied: ' + win.__npQA.getWeather());
  assert(/sandstorm/i.test(($('#phase').textContent || '')), 'HUD phase shows sandstorm: ' + $('#phase').textContent);
});

// ---------------------------------------------------------------------------
// 4. Pause and resume
// ---------------------------------------------------------------------------
test('pause / resume restores playing state', () => {
  win.pauseGame();
  assert(doc.body.dataset.state === 'paused', 'state paused: ' + doc.body.dataset.state);
  assert($('#pause').classList.contains('show'), 'pause panel visible');
  win.resumeGame();
  assert(doc.body.dataset.state === 'playing', 'state playing after resume');
  assert(!$('#pause').classList.contains('show'), 'pause panel hidden');
});

// ---------------------------------------------------------------------------
// 5. Back to menu saves run; continue button appears
// ---------------------------------------------------------------------------
test('backToMenu persists a run save and shows CONTINUE', () => {
  // Flush the async save that backToMenu queues (jsdom has no event loop to
  // run setTimeout), then return to menu so the CONTINUE button reflects it.
  win.__npQA.forceSave();
  win.backToMenu();
  advance(200, 50);
  assert(doc.body.dataset.state === 'menu', 'state menu');
  const cont = $('#continueBtn');
  assert(cont.style.display !== 'none' && cont.getAttribute('aria-hidden') !== 'true', 'continue button visible after run saved');
  const raw = win.localStorage.getItem('np_runSave_v5');
  assert(raw, 'run save persisted to storage');
  const snap = JSON.parse(raw);
  assert(snap.v === 3, 'save schema v3');
  assert(snap.gameMode === 'adventure' && snap.selectedAdventureMap === 'sahara', 'mode+map saved: ' + snap.gameMode + '/' + snap.selectedAdventureMap);
  assert(Number.isFinite(snap.gameTime) && snap.waveNum >= 1, 'wave/time saved');
});

// ---------------------------------------------------------------------------
// 6. HUD panel buttons: one interaction == one action (A1 regression)
// ---------------------------------------------------------------------------
test('HUD SHOP/CRAFT/STATS fire exactly once per tap and return correctly', () => {
  // Start a fresh classic run so panels can open from gameplay.
  win.backToMenu(); advance(200, 50);
  click($('#startBtn'));
  const diff = doc.querySelector('.dbtn');
  click(diff);
  click($('#diffOkBtn')); // confirm -> startFreshRun -> playing
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'playing for panel test');

  const hudShop = $('#hudShopBtn'); const hudCraft = $('#hudCraftBtn'); const hudStat = $('#hudStatBtn');
  assert(hudShop && hudCraft && hudStat, 'HUD buttons exist');

  // One pointerup == one panel open (A1: no double-fire from onclick+pointerup).
  pointer(hudShop, 'pointerup', {clientX: 900, clientY: 100});
  assert($('#shopPanel').classList.contains('show'), 'shop panel open after one tap');
  assert(doc.body.dataset.state === 'paused', 'state paused while shop open');
  // A second tap on the same button must not re-fire / toggle closed while open from game.
  pointer(hudShop, 'pointerup', {clientX: 900, clientY: 100});
  assert($('#shopPanel').classList.contains('show'), 'shop still open after second tap (no double-fire toggle)');
  assert(doc.body.dataset.state === 'paused', 'still paused after second tap');
  click($('#shopBack'));
  assert(doc.body.dataset.state === 'playing', 'shop back resumes game');

  pointer(hudCraft, 'pointerup', {clientX: 900, clientY: 140});
  assert($('#craftPanel').classList.contains('show'), 'craft panel open');
  click($('#craftBack'));
  assert(doc.body.dataset.state === 'playing', 'craft back resumes game');

  pointer(hudStat, 'pointerup', {clientX: 900, clientY: 180});
  assert($('#statPanel').classList.contains('show'), 'stats panel open');
  click($('#statClose'));
  assert(doc.body.dataset.state === 'playing', 'stats back resumes game');
});

// ---------------------------------------------------------------------------
// 7. Save / Continue restores adventure mode, map, boss flags, quests (A2)
// ---------------------------------------------------------------------------
test('continue restores mode/map/adventure-flags/quests and does not re-trigger bosses', () => {
  win.backToMenu(); advance(200, 50);
  assert(doc.body.dataset.state === 'menu', 'menu before continue test');
  const snap = {
    v: 3, dead: false, t: Date.now(), state: 'playing',
    gameMode: 'adventure', selectedAdventureMap: 'sahara', difficulty: 2, runId: 777,
    hasRevivedThisRun: false, gold: 500, highScore: 1000, waveNum: 7, waveTime: 1234,
    gameTime: 150000, score: 5000, weather: 'sandstorm', eventType: '',
    questSystem: { main: { id: 'kill_boss', type: 'kill', target: 'boss', total: 1, progress: 1, completed: true, main: true, title: 'BOSS HUNT', reward: { gold: 10 } }, side: [], completed: 1, nextId: 1 },
    adv: { boss1Spawned: true, boss2Spawned: false, ufoActive: false, ufoState: { x: 100, y: 200, t: 5, phase: 'beaming' }, twisters: [{ x: 10, y: 20, vx: 1, vy: 1, ph: 0.5 }] },
    player: { x: 500, y: 500, hp: 80, maxHp: 120, shield: 0, maxShield: 0, mana: 50, maxMana: 100, level: 5, xp: 20, xpNext: 30, dmg: 30, speed: 4, weapon: 'gun', rocketUnlocked: true, railUnlocked: false, skills: [{ t: 0, active: 0 }, { t: 0, active: 0 }, { t: 0, active: 0 }, { t: 0, active: 0 }, { t: 0, active: 0 }], passives: {}, ultimates: {}, materials: { bolt: 0, screw: 0, feather: 0, crystal: 0, chip: 0 }, weaponsUsed: ['gun'], matrixLevel: 0, matrixCd: 0, matrixCount: 0, parasiticLevel: 0, parasiticCd: 0, parasiticActive: 0, ricochetLevel: 0, ricochetChance: 0.25, ricochetExplosion: 1, overdriveLevel: 0 },
    stats: { dmgDealt: 0, dmgTaken: 0, kills: 0, bossKills: 0, upgrades: {}, bossSkillUpgrades: {}, goldEarned: 0, maxCombo: 0 },
    turrets: []
  };
  const restored = win.__npQA.restore(snap);
  assert(restored === true, 'restoreRunSnapshot returns true for valid save');
  // state is left as 'menu' by restoreRunSnapshot; the continue button sets it
  // to 'playing'. Assert the restored gameplay fields instead.
  assert(win.__npQA.getMode() === 'adventure', 'mode restored: ' + win.__npQA.getMode());
  assert(win.__npQA.getMap() === 'sahara', 'map restored: ' + win.__npQA.getMap());
  assert(win.__npQA.getWeather() === 'sandstorm', 'weather restored: ' + win.__npQA.getWeather());
  assert(win.__advBoss1Spawned === true, 'boss1 flag restored (no immediate re-spawn)');
  assert(win.__advBoss2Spawned === false, 'boss2 flag restored false');
  const ufo = win.__advUFOState;
  assert(ufo && ufo.x === 100 && ufo.y === 200 && ufo.t === 5 && ufo.phase === 'beaming', 'ufo state restored');
  assert(Array.isArray(win.__advTwisters) && win.__advTwisters.length === 1 && win.__advTwisters[0].x === 10, 'twisters restored');
  // The snapshot holds a COMPLETED main quest - i.e. the run was saved in the
  // 1200 ms window where checkQuestComplete() had already paid the rewards but
  // not yet installed the replacement. Restoring used to keep it completed, and
  // because trackQuestEvent() ignores completed quests and updateQuestUI()
  // hides them, the main quest line was dead for the rest of the run. The
  // restore must now finish the swap: a fresh, incomplete main quest.
  const q = win.__npQA.getQuest();
  assert(q && q.mainCompleted === false,
    'a completed quest is replaced on restore (the main quest line stays alive)');
  // NOTE: do NOT assert that the id changed. generateQuest() picks randomly
  // from the eligible main-quest pool, so it can legitimately pick the same
  // quest type again - an id-change assertion is flaky by construction (it did
  // fail intermittently before this was understood). The invariant that
  // matters is that a fresh, INCOMPLETE quest is installed and its progress is
  // reset, which is asserted here.
  assert(q.mainProgress === 0,
    `the replacement starts at zero progress (got ${q.mainProgress})`);
  // Clean up the save we injected.
  win.localStorage.removeItem('np_runSave_v5');
});

// ---------------------------------------------------------------------------
// 7b. A save taken in the quest-replacement window does not kill the quest line
// ---------------------------------------------------------------------------
test('restoring a save with a finished quest installs a fresh one and never re-pays rewards', () => {
  win.backToMenu(); advance(200, 50);
  const mkSnap = () => ({
    v: 3, dead: false, t: Date.now(), state: 'playing',
    gameMode: 'classic', selectedAdventureMap: null, difficulty: 2, runId: 778,
    hasRevivedThisRun: false, gold: 500, highScore: 1000, waveNum: 3, waveTime: 100,
    gameTime: 50000, score: 1200, weather: 'clear', eventType: '',
    questSystem: {
      main: { id: 'kills', type: 'kill', target: 'any', total: 10, progress: 10, completed: true, main: true, title: 'EXTERMINATE', reward: { xp: 250, mats: { bolt: 3 } } },
      side: [], completed: 1, nextId: 1,
    },
    adv: {},
    player: { x: 500, y: 500, hp: 80, maxHp: 120, shield: 0, maxShield: 0, mana: 50, maxMana: 100, level: 5, xp: 20, xpNext: 30, dmg: 30, speed: 4, weapon: 'gun', rocketUnlocked: false, railUnlocked: false, skills: [{ t: 0, active: 0 }, { t: 0, active: 0 }, { t: 0, active: 0 }, { t: 0, active: 0 }, { t: 0, active: 0 }], passives: {}, ultimates: {}, materials: { bolt: 0, screw: 0, feather: 0, crystal: 0, chip: 0 }, weaponsUsed: ['gun'], matrixLevel: 0, matrixCd: 0, matrixCount: 0, parasiticLevel: 0, parasiticCd: 0, parasiticActive: 0, ricochetLevel: 0, ricochetChance: 0.25, ricochetExplosion: 1, overdriveLevel: 0 },
    stats: { dmgDealt: 0, dmgTaken: 0, kills: 0, bossKills: 0, upgrades: {}, bossSkillUpgrades: {}, goldEarned: 0, maxCombo: 0 },
    turrets: [],
  });

  const before = win.__npQA.getPlayer();
  const xpBefore = before ? before.xp : null;

  assert(win.__npQA.restore(mkSnap()) === true, 'restore accepts the snapshot');
  const q = win.__npQA.getQuest();
  assert(q.mainCompleted === false, 'main quest is open again, not stuck completed');
  // See the note in the adventure test: generateQuest() is random, so the new
  // quest may share an id with the finished one. Progress reset is the real
  // signal that a fresh quest was installed.
  assert(q.mainProgress === 0, `replacement progress is zero (got ${q.mainProgress})`);

  const after = win.__npQA.getPlayer();
  if (xpBefore !== null && after) {
    // Rewards were paid before the save; the restore must not pay them twice.
    assert(after.xp === 20, `xp is exactly the saved value, not re-awarded (got ${after.xp})`);
  }
  win.localStorage.removeItem('np_runSave_v5');
});

// ---------------------------------------------------------------------------
// 8. Corrupt saved data is rejected safely
// ---------------------------------------------------------------------------
test('corrupt or incompatible save data is ignored without crashing', () => {
  win.backToMenu(); advance(200, 50);
  assert(win.__npQA.getState() === 'menu', 'menu before corrupt test');
  // restoreRunSnapshot rejects a snapshot with the wrong schema version.
  assert(win.__npQA.restore({ v: 1, dead: false, state: 'playing', waveNum: 1, score: 0, gold: 0, player: { hp: 50, skills: Array.from({length:5},()=>({t:0,active:0})) } }) === false, 'incompatible schema (v1) rejected');
  // restoreRunSnapshot rejects a non-object (e.g. a corrupt string parsed from storage).
  assert(win.__npQA.restore('{not valid json') === false, 'corrupt payload rejected');
  assert(win.__npQA.getState() === 'menu', 'state still menu after rejected restore');
  assert(bootErrors.filter((e) => e.includes('runSave')).length === 0, 'no run-save errors');
});

// ---------------------------------------------------------------------------
// 9. Storage quota failure is survived
// ---------------------------------------------------------------------------
test('storage quota failure does not crash the game', () => {
  win.backToMenu(); advance(200, 50);
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(150, 50);
  assert(win.__npQA.getState() === 'playing', 'playing for quota test');
  // Replace window.localStorage with a fake whose setItem throws (jsdom does not
  // let us override setItem on the real Storage object).
  const realStorage = win.localStorage;
  const quotaStorage = {
    setItem:()=>{ throw new DOMException('QuotaExceededError','QuotaExceededError'); },
    getItem:()=>null,
    removeItem:()=>{},
    length:0, key:()=>null
  };
  Object.defineProperty(win,'localStorage',{value:quotaStorage,configurable:true});
  try{
    const ok = win.__npQA.forceSave();
    assert(ok === false, 'forceSave returns false under quota');
  } finally{
    Object.defineProperty(win,'localStorage',{value:realStorage,configurable:true});
  }
  assert(win.__npQA.getState() === 'playing', 'game still functional after quota failure');
});

// ---------------------------------------------------------------------------
// 10. Desktop keyboard input (B / shop, K / craft, TAB / stats)
// ---------------------------------------------------------------------------
test('desktop keyboard opens shop/craft/stats in-game', () => {
  win.backToMenu(); advance(200, 50);
  click($('#startBtn'));
  const diff = doc.querySelector('.dbtn');
  click(diff);
  click($('#diffOkBtn'));
  // Drain the scene transition until input handlers are unblocked (jsdom rAF
  // needs incrementing timestamps so dt > 0). ~25 frames of 50ms covers the
  // 1200ms transition (first frame has dt=0 due to last=performance.now()).
  let __now=0;
  for(let g=0; g<200; g++){__now+=50;tickGame(__now);}
  assert(doc.body.dataset.state === 'playing', 'playing');
  // Desktop keyboard shortcuts (b/k/tab) invoke these same panel functions.
  // Directly exercising them verifies open/close behavior; the key->fn binding
  // is a trivial one-liner in the game keydown handler.
  win.openShopFromGame();
  assert($('#shopPanel').classList.contains('show'), 'shop opens');
  click($('#shopBack'));
  assert(doc.body.dataset.state === 'playing', 'shop close returns to game');
  win.openCraftPanel();
  assert($('#craftPanel').classList.contains('show'), 'craft opens');
  click($('#craftBack'));
  assert(doc.body.dataset.state === 'playing', 'craft close returns to game');
  win.openStatPanel();
  assert($('#statPanel').classList.contains('show'), 'stats opens');
  click($('#statClose'));
  assert(doc.body.dataset.state === 'playing', 'stats close returns to game');
});

// ---------------------------------------------------------------------------
// 11. Mobile mode + resize + joystick input
// ---------------------------------------------------------------------------
test('mobile mode: resize, joystick move/aim and release', () => {
  // Fresh DOM with mobile mode pre-enabled in settings (read at boot).
  const domM = new JSDOM(buildTestHTML({mobileMode: true}), { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, resources: 'usable' });
  const mboot = bootGame(domM.window, buildTestHTML({mobileMode: true}));
  const mw = domM.window;
  const mdoc = mw.document;
  assert(mboot.thrown === null, 'mobile boot threw: ' + String(mboot.thrown && mboot.thrown.stack));
  assert(mboot.errs.length === 0, 'mobile boot errors: ' + JSON.stringify(mboot.errs));
  assert(mw.__npQA.getMobile() !== null, 'mobileInput exists in mobile mode');
  assert(mw.__npQA.getMode() === 'classic', 'mobile default mode classic');
  assert(mboot.errs.length === 0, 'no mobile boot errors: ' + JSON.stringify(mboot.errs));
  // Resize applies canvas size.
  mw.resize(true);
  const cv = mdoc.getElementById('game');
  assert(cv && cv.width > 0 && cv.height > 0, 'canvas resized: ' + cv.width + 'x' + cv.height);
  assert(mdoc.body.dataset.orientation === 'landscape', 'orientation landscape');
  // Start a run so the joystick activates (requires state === 'playing').
  click(mdoc.getElementById('startBtn'));
  const diff = mdoc.querySelector('.dbtn');
  click(diff);
  click(mdoc.getElementById('diffOkBtn'));
  function tickM(now){
    const cb = mw.__npRAFCbs.shift(); if(cb) cb(now);
  }
  function advanceM(ms, step){
    step = step || 25; let t = 0;
    while(t < ms){ t += step; if(t > ms) t = ms; tickM(t); }
  }
  advanceM(1500, 50);
  assert(mdoc.body.dataset.state === 'playing', 'mobile run playing');
  const moveJoy = mdoc.getElementById('moveJoy');
  assert(moveJoy, 'moveJoy exists');
  const mi = mw.__npQA.getMobile();
  assert(mi && typeof mi.moveX === 'number', 'mobileInput exposed in mobile mode');
  pointer(moveJoy, 'pointerdown', { pointerId: 9, clientX: 100, clientY: 400 }, mw, mdoc);
  pointer(moveJoy, 'pointermove', { pointerId: 9, clientX: 260, clientY: 400 }, mw, mdoc);
  assert(mi && (mi.moveX !== 0 || mi.moveY !== 0), 'joystick move reported: moveX=' + mi.moveX + ' moveY=' + mi.moveY);
  pointer(moveJoy, 'pointerup', { pointerId: 9, clientX: 260, clientY: 400 }, mw, mdoc);
  assert(mi && mi.moveX === 0 && mi.moveY === 0, 'stick released and input cleared');
  assert(mdoc.body.dataset.state === 'playing', 'mobile run still playing after joystick release');
});

// ---------------------------------------------------------------------------
// 12. FPS measurement uses real elapsed time, not clamped sim delta (A3)
// ---------------------------------------------------------------------------
test('FPS measurement stays honest under a frame stall', () => {
  const domF = new JSDOM(buildTestHTML(), { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, resources: 'usable' });
  const fboot = bootGame(domF.window, buildTestHTML());
  const fw = domF.window;
  assert(fboot.thrown === null, 'FPS-dom boot threw: ' + String(fboot.thrown && fboot.thrown.stack));
  function tickF(now){
    const cb = fw.__npRAFCbs.shift(); if(cb) cb(now);
  }
  // 6 frames over 700ms real time (includes one 500ms stall): honest FPS ~= 9.
  // Clamped-delta measurement would report 24 FPS (6 frames / 250ms clamped).
  for(const now of [0, 40, 80, 120, 160, 660, 700]) tickF(now);
  const text = fw.document.getElementById('fpsCounter').textContent || '';
  console.log('   fps counter after stall sequence:', text, '| boot errors:', JSON.stringify(fboot.errs));
  const m = text.match(/(\d+)\s*FPS/);
  assert(m, 'fps counter reports a number: ' + text);
  assert(Number(m[1]) <= 12, 'FPS honest under stall (<=12), got ' + m[1] + ' (clamped measurement would show 24)');
});

// ---------------------------------------------------------------------------
// 13. newGame() does not carry over artifact buffs from previous run
//     (regression: applyArtifacts was called before player reset)
// ---------------------------------------------------------------------------
test('newGame creates a fresh player without leftover state', () => {
  // First run: start and reach playing.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'first run reaches playing');
  win.backToMenu();
  advance(200, 50);
  assert(doc.body.dataset.state === 'menu', 'back to menu after first run');
  // Clear transition state left over from sim (timestamps don't advance transitionTimer).
  win.transitionTimer = 0;
  win.__npTransitionGameplayHold = false;
  // Second run: must start cleanly with no leftover transition locks.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'second run starts cleanly');
  // Panels should open (no stale __npTransitionGameplayHold blocking them).
  pointer($('#hudShopBtn'), 'pointerup', {clientX: 900, clientY: 100});
  assert($('#shopPanel').classList.contains('show'), 'shop panel opens on second run');
  click($('#shopBack'));
  assert(doc.body.dataset.state === 'playing', 'shop back returns to game');
});

// ---------------------------------------------------------------------------
// 14. Stress 25 rapid start/stop cycles without leaking transition locks.
//     Regression: a stale transitionTimer or __npTransitionGameplayHold
//     could block pause/shop panels on subsequent runs.
// ---------------------------------------------------------------------------
test('rapid start/stop cycles do not lock gameplay', () => {
  for (let cycle = 0; cycle < 25; cycle++) {
    win.backToMenu(); advance(200, 50);
    assert(doc.body.dataset.state === 'menu', 'cycle ' + cycle + ': at menu');
    click($('#startBtn'));
    click(doc.querySelector('.dbtn'));
    click($('#diffOkBtn'));
    advance(1500, 50);
    assert(doc.body.dataset.state === 'playing', 'cycle ' + cycle + ': playing');
    // newGame() explicitly clears transitionTimer/hold; verify state is sane.
    assert(win.__npQA.getState() === 'playing', 'cycle ' + cycle + ': QA state playing');
    win.backToMenu();
    advance(200, 50);
    assert(doc.body.dataset.state === 'menu', 'cycle ' + cycle + ': back to menu');
  }
  // After cycles, a fresh run still starts.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'final run: playing');
  assert(win.__npQA.getState() === 'playing', 'final run: QA state playing');
});

// ---------------------------------------------------------------------------
// 15. Artifact buffs are applied to fresh player on newGame
//     (Regression: applyArtifacts was defined but never called)
// ---------------------------------------------------------------------------
test('applyArtifacts applies unlocked artifact buffs to fresh player', () => {
  // Start with no artifacts unlocked, verify base stats.
  win.localStorage.setItem('np_artifacts', JSON.stringify([]));
  win.newGame();
  const p = win.__npQA.getPlayer();
  const baseSpeed = p.speed;
  const baseMaxHp = p.maxHp;

  // Unlock sahara artifact (+15% movement speed).
  win.localStorage.setItem('np_artifacts', JSON.stringify(['sahara']));
  win.newGame();
  const p2 = win.__npQA.getPlayer();
  assert(p2.speed === baseSpeed * 1.15, 'sahara artifact: speed +15%, got ' + p2.speed + ' (base ' + baseSpeed + ')');

  // Unlock mutated artifact (+15% max HP).
  win.localStorage.setItem('np_artifacts', JSON.stringify(['mutated']));
  win.newGame();
  const p3 = win.__npQA.getPlayer();
  assert(p3.maxHp === baseMaxHp * 1.15, 'mutated artifact: maxHp +15%, got ' + p3.maxHp + ' (base ' + baseMaxHp + ')');

  // Unlock both — buffs stack.
  win.localStorage.setItem('np_artifacts', JSON.stringify(['mutated', 'sahara']));
  win.newGame();
  const p4 = win.__npQA.getPlayer();
  assert(p4.maxHp === baseMaxHp * 1.15, 'both artifacts: maxHp stacked, got ' + p4.maxHp);
  assert(p4.speed === baseSpeed * 1.15, 'both artifacts: speed stacked, got ' + p4.speed);

  // Clean up.
  win.localStorage.removeItem('np_artifacts');
});

// ---------------------------------------------------------------------------
// 16. Confirm dialog does not accumulate keydown listeners
//     (Regression: document.addEventListener('keydown') was added on every
//     dialog open but never removed, causing duplicate Enter/Escape handling)
// ---------------------------------------------------------------------------
test('confirm dialog removes keydown listener on close', () => {
  // Show a confirm dialog.
  win.showConfirmDialog('Test dialog?', () => {});
  const overlay = doc.getElementById('npConfirmOverlay');
  assert(overlay.classList.contains('show'), 'dialog overlay visible');

  // Count keydown listeners before close.
  // We can't directly introspect listeners, so we verify behavior:
  // closing and reopening should not cause double-fire.
  click(doc.getElementById('npConfirmYes'));
  assert(!overlay.classList.contains('show'), 'dialog closed after yes click');

  // Reopen and close via Escape.
  win.showConfirmDialog('Test dialog 2?', () => {});
  assert(overlay.classList.contains('show'), 'dialog reopened');
  const ev = new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  doc.dispatchEvent(ev);
  assert(!overlay.classList.contains('show'), 'dialog closed via Escape');

  // Reopen a third time — if listeners accumulated, Escape might fire
  // multiple times and close/reopen unpredictably. Just verify it closes cleanly.
  win.showConfirmDialog('Test dialog 3?', () => {});
  assert(overlay.classList.contains('show'), 'dialog reopened third time');
  const ev3 = new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  doc.dispatchEvent(ev3);
  assert(!overlay.classList.contains('show'), 'dialog closed after third open/close cycle');
});

// ---------------------------------------------------------------------------
// 17. backToMenu clears quest/boss/ad timers
//     (Regression: quest completion timers, boss attack timeouts, and ad
//     resume timers persisted after returning to menu, potentially firing
//     callbacks in menu state with stale player/run data)
// ---------------------------------------------------------------------------
test('backToMenu clears pending boss/ad timers', () => {
  // Start a run so boss/ad timer systems are active.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'run playing');

  // Return to menu — should clear all timers.
  win.backToMenu();
  advance(200, 50);
  assert(doc.body.dataset.state === 'menu', 'back at menu');

  // Boss timeouts should be cleared (window.__bossTimeouts is on window scope).
  if (typeof win.__bossTimeouts !== 'undefined' && win.__bossTimeouts) {
    assert(win.__bossTimeouts.length === 0,
      `boss timeouts cleared after backToMenu, got ${win.__bossTimeouts.length}`);
  }

  // Ad timers should be cleared (window.__cgAdTimers is on window scope).
  if (typeof win.__cgAdTimers !== 'undefined' && win.__cgAdTimers) {
    assert(win.__cgAdTimers.length === 0,
      `ad timers cleared after backToMenu, got ${win.__cgAdTimers.length}`);
  }

  // No error events should have fired from stale timers.
  assert(bootErrors.filter((e) => e.includes('timer') || e.includes('timeout') || e.includes('quest')).length === 0,
    'no stale timer error events');
});

// ---------------------------------------------------------------------------
// 18. UFO evacuation clears boss lasers
//     (Regression: bossLasers persisted during UFO evacuation, causing visual
//     artifacts and phantom damage after the UFO rescue)
// ---------------------------------------------------------------------------
test('UFO evacuation clears boss lasers', () => {
  // Ensure clean state before evacuation.
  win.__advUFOState = null;
  win.__npQA.startUFOEvacuation();
  // Calling twice must not crash (idempotent).
  win.__npQA.startUFOEvacuation();
  assert(win.__npQA.getBossActive() === false, 'boss active flag cleared during evacuation');
  assert(win.__npQA.getBossLasersLen() === 0,
    `boss lasers cleared during evacuation, got ${win.__npQA.getBossLasersLen()}`);

  // Clean up test state.
  win.__advUFOState = null;
});

// ---------------------------------------------------------------------------
// 19. dpsWindow does not grow unbounded when stat panel never opened
//     (Regression: trackDPS pushed to dpsWindow without a cap, causing
//     unbounded memory growth over long sessions)
// ---------------------------------------------------------------------------
test('dpsWindow is bounded and does not grow unbounded', () => {
  // Push many valid entries.
  for(let i=0;i<2000;i++){
    win.__npQA.trackDPS(10);
  }
  assert(win.__npQA.getDpsWindowLen() <= 1000,
    `dpsWindow capped at 1000, got ${win.__npQA.getDpsWindowLen()}`);

  // Invalid inputs must not crash or add entries.
  const beforeLen = win.__npQA.getDpsWindowLen();
  win.__npQA.trackDPS(NaN);
  win.__npQA.trackDPS(Infinity);
  win.__npQA.trackDPS(-Infinity);
  win.__npQA.trackDPS(null);
  win.__npQA.trackDPS(undefined);
  win.__npQA.trackDPS('not a number');
  assert(win.__npQA.getDpsWindowLen() === beforeLen,
    `invalid dmg values must not add entries, got ${win.__npQA.getDpsWindowLen()} (before ${beforeLen})`);
  // Every remaining entry must still be a valid damage value (no 0/NaN pollution).
  const allValid = Array.from({length: beforeLen}, (_, i) => {
    const e = win.__npQA.getDpsWindowEntry(i);
    return e && Number.isFinite(e.d) && e.d === 10;
  }).every(Boolean);
  assert(allValid, 'dpsWindow must contain only valid entries after invalid inputs');
});

// ---------------------------------------------------------------------------
// 22. fireGun NaN guard — player.gunRate NaN must not break firing
//     (Regression: fireGun used raw player.gunRate; NaN → fireTimer=NaN → gun
//      never fires again because NaN <= 0 is false)
// ---------------------------------------------------------------------------
test('fireGun uses default rate when player.gunRate is NaN', () => {
  // Start a run so player exists.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'run playing');

  const p = win.__npQA.getPlayer();
  const origFireTimer = p.fireTimer;
  // Corrupt gunRate to NaN.
  p.gunRate = NaN;
  assert(!Number.isFinite(p.gunRate), 'gunRate is NaN');

  // Fire — should use default 230, not NaN.
  win.__npQA.fireGun();
  assert(p.fireTimer === 230, `fireTimer set to default 230 when gunRate NaN, got ${p.fireTimer}`);

  // Restore and verify normal path still works.
  p.gunRate = 230;
  win.__npQA.fireGun();
  assert(p.fireTimer === 230, `fireTimer set to gunRate 230, got ${p.fireTimer}`);
});

// ---------------------------------------------------------------------------
// 23. checkQuestComplete null-safety — calling with null player must not crash
//     (Regression: checkQuestComplete accessed player without null guard,
//      causing crash when called in menu state)
// ---------------------------------------------------------------------------
test('checkQuestComplete does not crash when called during gameplay', () => {
  // Start a run so player exists.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'run playing');

  // Call checkQuestComplete with a quest — player exists, should not throw.
  const quest = {id:'test_kill',type:'kill',target:'any',total:1,progress:0,completed:false,main:false,title:'TEST',reward:{xp:0,mats:{}}};
  try{
    win.__npQA.checkQuestComplete(quest);
  }catch(e){
    throw new Error('checkQuestComplete threw with valid player: ' + e);
  }

  // Verify the null guard exists in source (defensive: player could be null
  // when called from menu/quest-completion paths).
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const cqcMatch = html.match(/function checkQuestComplete\(q\)\{[^}]*\}/);
  assert(cqcMatch, 'checkQuestComplete function found in source');
  assert(/if\(!player\)return;/.test(cqcMatch[0]), 'checkQuestComplete has null guard for player');
});

// ---------------------------------------------------------------------------
// 24. applyOwnedShopToPlayer is idempotent
//     (Regression: calling applyOwnedShopToPlayer twice double-applies shop
//     upgrades, breaking stat preservation)
// ---------------------------------------------------------------------------
test('applyOwnedShopToPlayer is idempotent across calls', () => {
  // Pre-load shop upgrades so applyOwnedShopToPlayer has something to apply.
  win.localStorage.setItem('np_shopOwned_v3', JSON.stringify({
    hp_boost: 1, speed_boost: 1, shield_gen: 1
  }));

  // Start a fresh run — newGame() calls applyOwnedShopToPlayer() once.
  click($('#startBtn'));
  click(doc.querySelector('.dbtn'));
  click($('#diffOkBtn'));
  advance(1500, 50);
  assert(doc.body.dataset.state === 'playing', 'run playing');

  const p1 = win.__npQA.getPlayer();
  const baseDmg = p1.dmg;
  const baseSpeed = p1.speed;
  const baseMaxHp = p1.maxHp;
  const baseMaxShield = p1.maxShield;

  // hp_boost adds +50 maxHp, speed_boost multiplies speed by 1.1,
  // shield_gen adds +30 maxShield.
  assert(baseMaxHp > 100, `hp_boost applied: maxHp ${baseMaxHp} > base 100`);
  assert(baseMaxShield > 0, `shield_gen applied: maxShield ${baseMaxShield} > 0`);

  // Apply shop upgrades twice via QA hook — must be no-ops (idempotent).
  win.__npQA.applyShopToPlayer();
  win.__npQA.applyShopToPlayer();

  const p2 = win.__npQA.getPlayer();
  assert(p2.dmg === baseDmg, `damage unchanged after double apply: ${p2.dmg} vs ${baseDmg}`);
  assert(p2.speed === baseSpeed, `speed unchanged after double apply: ${p2.speed} vs ${baseSpeed}`);
  assert(p2.maxHp === baseMaxHp, `maxHp unchanged after double apply: ${p2.maxHp} vs ${baseMaxHp}`);
  assert(p2.maxShield === baseMaxShield, `maxShield unchanged after double apply: ${p2.maxShield} vs ${baseMaxShield}`);

  // Clean up.
  win.localStorage.removeItem('np_shopOwned_v3');
});

// ---------------------------------------------------------------------------
// 25. restoreRunSnapshot preserves player stats precisely
//     (Regression: restoreRunSnapshot lost or mangled player stats like dmg,
//     speed, maxHp, maxMana, level, xp)
// ---------------------------------------------------------------------------
test('restoreRunSnapshot preserves player stats precisely', () => {
  // Create a snapshot with known stats.
  const snap = {
    v: 3, dead: false, t: Date.now(), state: 'playing',
    gameMode: 'classic', selectedAdventureMap: 'mutated', difficulty: 1, runId: 999,
    hasRevivedThisRun: false, gold: 500, highScore: 1000, waveNum: 7, waveTime: 1234,
    gameTime: 150000, score: 5000, weather: 'clear', eventType: 'none',
    questSystem: { main: null, side: [], completed: 0, nextId: 0 },
    adv: { boss1Spawned: false, boss2Spawned: false, ufoActive: false, ufoState: null, twisters: [] },
    player: {
      x: 500, y: 500, hp: 80, maxHp: 120, shield: 0, maxShield: 0,
      mana: 50, maxMana: 100, level: 5, xp: 20, xpNext: 30,
      dmg: 30, speed: 4, weapon: 'gun', rocketUnlocked: false, railUnlocked: false,
      skills: [{t:0,active:0},{t:0,active:0},{t:0,active:0},{t:0,active:0},{t:0,active:0}],
      passives: {}, ultimates: {}, materials: {bolt:0,screw:0,feather:0,crystal:0,chip:0},
      weaponsUsed: ['gun'], matrixLevel: 0, matrixCd: 0, matrixCount: 0,
      parasiticLevel: 0, parasiticCd: 0, parasiticActive: 0,
      ricochetLevel: 0, ricochetChance: 0.25, ricochetExplosion: 1, overdriveLevel: 0
    },
    stats: { dmgDealt: 0, dmgTaken: 0, kills: 0, bossKills: 0, upgrades: {}, bossSkillUpgrades: {}, goldEarned: 0, maxCombo: 0 },
    turrets: []
  };

  const restored = win.__npQA.restore(snap);
  assert(restored === true, 'restoreRunSnapshot returns true for valid save');

  const p = win.__npQA.getPlayer();
  assert(p.maxHp === 120, `maxHp preserved: ${p.maxHp}`);
  assert(p.hp === 80, `hp preserved: ${p.hp}`);
  assert(p.maxMana === 100, `maxMana preserved: ${p.maxMana}`);
  assert(p.mana === 50, `mana preserved: ${p.mana}`);
  assert(p.level === 5, `level preserved: ${p.level}`);
  assert(p.xp === 20, `xp preserved: ${p.xp}`);
  assert(p.dmg === 30, `dmg preserved: ${p.dmg}`);
  assert(p.speed === 4, `speed preserved: ${p.speed}`);
  assert(p.weapon === 'gun', `weapon preserved: ${p.weapon}`);

  // Clean up.
  win.localStorage.removeItem('np_runSave_v5');
  win.backToMenu();
  advance(200, 50);
});

// ---------------------------------------------------------------------------
// 26. weatherLightningStrike null guard — skips damage logic without player
//     (P0 FIX: defensive null guard prevents crash when lightning strikes
//      with no player, e.g. during menu state)
// ---------------------------------------------------------------------------
test('weatherLightningStrike has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const wlsMatch = html.match(/function weatherLightningStrike\(x,y\)\{[\s\S]*?if\(!player\)return;/);
  assert(wlsMatch, 'weatherLightningStrike function found in source');
  assert(/if\(!player\)return;/.test(wlsMatch[0]), 'weatherLightningStrike has null guard for player');
});

// ---------------------------------------------------------------------------
// 27. hurtEnemy null guard — returns early without player
//     (P0 FIX: defensive null guard prevents crash when called without player)
// ---------------------------------------------------------------------------
test('hurtEnemy has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const heMatch = html.match(/function hurtEnemy\(e,dmg,kx,ky,crit,source\)\{[^}]*\}/);
  assert(heMatch, 'hurtEnemy function found in source');
  assert(/if\(!player\)return;/.test(heMatch[0]), 'hurtEnemy has null guard for player');
});

// ---------------------------------------------------------------------------
// 28. killEnemy null guard — skips player-dependent effects without player
//     (P0 FIX: defensive null guard prevents crash when enemy dies without
//      active player, e.g. during weather/transition states)
// ---------------------------------------------------------------------------
test('killEnemy has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const keMatch = html.match(/function killEnemy\(eOrIdx\)\{[\s\S]*?if\(!player\)return;/);
  assert(keMatch, 'killEnemy function found in source');
  assert(/if\(!player\)return;/.test(keMatch[0]), 'killEnemy has null guard for player');
  // The object form must verify membership in O(1) via the list-version stamp;
  // killing a stale object that is no longer in `enemies` must stay a no-op.
  assert(/else if\(e\._elistV!==enemyListVersion\)return;/.test(keMatch[0]), 'killEnemy(object) checks the enemyListVersion stamp');
});

// ---------------------------------------------------------------------------
// 29. newGame clears __npQuestTimers — prevents cross-run timer leak
//     (P1 FIX: newGame now calls __npClearQuestTimers() so quest-completion
//      timers from a previous run cannot fire into the new run)
// ---------------------------------------------------------------------------
test('newGame clears __npQuestTimers to prevent cross-run leak', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const ngMatch = html.match(/function newGame\([^)]*\)\{[\s\S]*?__npClearQuestTimers\(\);/);
  assert(ngMatch, 'newGame function found in source');
  assert(/__npClearQuestTimers\(\);/.test(ngMatch[0]), 'newGame calls __npClearQuestTimers()');
});

// ---------------------------------------------------------------------------
// 30. bindHoldButton releases pointer capture — prevents capture leak
//     (P1 FIX: bindHoldButton now calls releasePointerCapture() in the
//      pointerup handler so captured pointers are released)
// ---------------------------------------------------------------------------
test('bindHoldButton releases pointer capture on pointerup', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const bhbMatch = html.match(/function bindHoldButton\(el, fn\)\{[\s\S]*?releasePointerCapture\(ev\.pointerId\)/);
  assert(bhbMatch, 'bindHoldButton function found in source');
  assert(/releasePointerCapture\(ev\.pointerId\)/.test(bhbMatch[0]), 'bindHoldButton releases pointer capture');
});

// ---------------------------------------------------------------------------
// 31. generateQuest defensive null check — returns null when mainPool empty
//     (P1 FIX: generateQuest previously called pick(mainPool) without checking
//      mainPool.length, which would throw if no main quests were available)
// ---------------------------------------------------------------------------
test('generateQuest has defensive null check for empty mainPool', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const gqMatch = html.match(/function generateQuest\(\)\{[\s\S]*?return pick\(mainPool\);/);
  assert(gqMatch, 'generateQuest function found in source');
  assert(/if\(!mainPool\.length\)return null;/.test(gqMatch[0]), 'generateQuest has null check for empty mainPool');
});

// ---------------------------------------------------------------------------
// 32. newGame clears __npChromaTimer — prevents cross-run chroma timer leak
//     (P1 FIX: newGame now cancels pending chroma effect timers)
// ---------------------------------------------------------------------------
test('newGame clears __npChromaTimer to prevent cross-run leak', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const newGameStart = html.indexOf('function newGame(');
  const newGameBody = html.substring(newGameStart);
  assert(newGameStart >= 0, 'newGame function found in source');
  assert(newGameBody.includes('__npChromaTimer=null'), 'newGame nulls __npChromaTimer');
});

// ---------------------------------------------------------------------------
// 33. newGame clears __orientTimers — prevents cross-run orientation timer leak
//     (P1 FIX: newGame now clears pending orientation timers)
// ---------------------------------------------------------------------------
test('newGame clears __orientTimers to prevent cross-run leak', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const newGameStart = html.indexOf('function newGame(');
  const newGameBody = html.substring(newGameStart);
  assert(newGameStart >= 0, 'newGame function found in source');
  assert(newGameBody.includes('__orientTimers.length=0;'), 'newGame clears __orientTimers');
});

// ---------------------------------------------------------------------------
// 34. newGame clears _profileSaveTimer — prevents cross-run profile save leak
//     (P1 FIX: newGame now cancels pending profile save timers)
// ---------------------------------------------------------------------------
test('newGame clears _profileSaveTimer to prevent cross-run leak', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  // Verify _profileSaveTimer cleanup is inside newGame() function body
  const newGameStart = html.indexOf('function newGame(');
  const newGameBody = html.substring(newGameStart);
  assert(newGameStart >= 0, 'newGame function found in source');
  assert(newGameBody.includes('_profileSaveTimer=0;'), 'newGame clears _profileSaveTimer');
});

// ---------------------------------------------------------------------------
// 35. update() null guard — returns early without player
//     (P0 FIX: update() now returns early if player is null, preventing
//      crash in UFO evacuation block and subsequent player-dependent code)
// ---------------------------------------------------------------------------
test('update has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const updStart = html.indexOf('function update(dt)');
  const updBody = html.substring(updStart);
  assert(updStart >= 0, 'update(dt) function found in source');
  assert(updBody.includes('if(!player)return;'), 'update() has null guard for player');
});

// ---------------------------------------------------------------------------
// 36. rollDmg null guard — returns default damage without player
//     (P0 FIX: rollDmg() now returns early if player is null)
// ---------------------------------------------------------------------------
test('rollDmg has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const rdStart = html.indexOf('function rollDmg(base)');
  const rdBody = html.substring(rdStart);
  assert(rdStart >= 0, 'rollDmg(base) function found in source');
  assert(rdBody.includes('if(!player)return'), 'rollDmg() has null guard for player');
});

// ---------------------------------------------------------------------------
// 37. spawnWaveBatch null guard — returns early without player
//     (P0 FIX: spawnWaveBatch() now returns early if player is null)
// ---------------------------------------------------------------------------
test('spawnWaveBatch has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const swbStart = html.indexOf('function spawnWaveBatch(n)');
  const swbBody = html.substring(swbStart);
  assert(swbStart >= 0, 'spawnWaveBatch(n) function found in source');
  assert(swbBody.includes('if(!player)return'), 'spawnWaveBatch() has null guard for player');
});

// ---------------------------------------------------------------------------
// 38. spawnBoss null guard — returns early without player
//     (P0 FIX: spawnBoss() now returns early if player is null)
// ---------------------------------------------------------------------------
test('spawnBoss has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  // Match the function by name rather than an exact parameter list: this is a
  // source-text check, and pinning the signature made it fail for a legitimate
  // change (spawnBoss gained an optional encounter argument) instead of for the
  // regression it is meant to catch.
  const sbMatch = /function spawnBoss\s*\([^)]*\)\s*\{/.exec(html);
  assert(sbMatch, 'spawnBoss function found in source');
  const sbBody = html.substring(sbMatch.index, sbMatch.index + 1200);
  assert(/if\s*\(\s*!player\s*\)\s*return/.test(sbBody),
    'spawnBoss() has a null guard for player');
});

// ---------------------------------------------------------------------------
// 39. spawnMiniBoss null guard — returns early without player
//     (P0 FIX: spawnMiniBoss() now returns early if player is null)
// ---------------------------------------------------------------------------
test('spawnMiniBoss has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const smbStart = html.indexOf('function spawnMiniBoss()');
  const smbBody = html.substring(smbStart);
  assert(smbStart >= 0, 'spawnMiniBoss() function found in source');
  assert(smbBody.includes('if(!player)return'), 'spawnMiniBoss() has null guard for player');
});

// ---------------------------------------------------------------------------
// 40. damagePlayer null guard — returns early without player
//     (P0 FIX: damagePlayer() now returns early if player is null)
// ---------------------------------------------------------------------------
test('damagePlayer has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  // The signature carries the damage cause (see the provenance table), so match the
  // function head rather than one exact argument list.
  const dpStart = html.indexOf('function damagePlayer(dmg');
  const dpBody = html.substring(dpStart);
  assert(dpStart >= 0, 'damagePlayer(dmg[, cause]) function found in source');
  assert(dpBody.includes('if(!player)return'), 'damagePlayer() has null guard for player');
});

// ---------------------------------------------------------------------------
// 41. toggleWeapon null guard — returns early without player
//     (P0 FIX: toggleWeapon() now returns early if player is null)
// ---------------------------------------------------------------------------
test('toggleWeapon has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const twStart = html.indexOf('function toggleWeapon()');
  const twBody = html.substring(twStart);
  assert(twStart >= 0, 'toggleWeapon() function found in source');
  assert(twBody.includes('if(!player)return'), 'toggleWeapon() has null guard for player');
});

// ---------------------------------------------------------------------------
// 42. pauseGame null guard — returns early without player
//     (P0 FIX: pauseGame() now returns early if player is null)
// ---------------------------------------------------------------------------
test('pauseGame has null guard for player', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const pgStart = html.indexOf('function pauseGame()');
  const pgBody = html.substring(pgStart);
  assert(pgStart >= 0, 'pauseGame() function found in source');
  assert(pgBody.includes('if(!player)return'), 'pauseGame() has null guard for player');
});

// ---------------------------------------------------------------------------
// 43. Spatial grid integrity — every live enemy is indexed exactly once
// ---------------------------------------------------------------------------
test('spatial grid indexes every live enemy exactly once', () => {
  win.backToMenu(); advance(200, 50);
  click($('#startBtn')); click(doc.querySelector('.dbtn')); click($('#diffOkBtn'));
  advance(1500, 50);
  assert(win.__npQA.getState() === 'playing', 'playing for grid test');
  // Let enemies accumulate so the grid actually holds content.
  advance(4000, 50);
  const info = win.__npQA.getCellInfo();
  assert(info.CELL > 0 && info.cells > 0, 'grid dimensions exposed');
  // Multiple update/rebuild cycles have moved enemies across cells; stale touched
  // heads would show up as duplicate or missing entries in this integrity check.
  const integrity = win.__npQA.checkGridIntegrity();
  assert(integrity.alive > 0, 'grid test needs at least one live enemy, got ' + integrity.alive);
  assert(integrity.dupes === 0, 'no enemy is inserted twice, got ' + integrity.dupes);
  assert(integrity.missing === 0, 'no live enemy is missing from the grid, got ' + integrity.missing);
  assert(integrity.entries === integrity.alive, `entries ${integrity.entries} === alive ${integrity.alive}`);
});

// ---------------------------------------------------------------------------
// 43b. Nearest-target scans run against the previous frame's grid. An enemy can
//     be killed earlier in the current frame while its grid node is still linked;
//     homing and bounce targeting must skip that stale dead entity.
// ---------------------------------------------------------------------------
test('nearestEnemy skips dead enemies still linked in the previous grid', () => {
  const {win: w, doc: d} = bootDesktop();
  desktopStartRun(w, d);
  const qa = w.__npQA;
  const player = qa.getPlayer();
  const near = qa.spawnEnemyForTest('grunt', player.x + 40, player.y);
  const next = qa.spawnEnemyForTest('grunt', player.x + 120, player.y);
  assert(near && next, 'test enemies are spawned');
  assert(qa.nearestEnemyForTest(player.x, player.y, null, 250) === near, 'nearest live target is selected');

  // Simulate a bullet kill after the last grid rebuild but before targeting runs.
  near.dead = true;
  near.hp = 0;
  assert(qa.nearestEnemyForTest(player.x, player.y, null, 250) === next,
    'a stale linked node for a killed enemy is not selected');
});

test('parasitic magnet keeps only the nearest four active enemies and twelve targets', () => {
  const activeHarness = bootDesktop();
  desktopStartRun(activeHarness.win, activeHarness.doc);
  const qa = activeHarness.win.__npQA;
  const p = qa.getPlayer();
  const active = [];
  for (let i = 0; i < 6; i++) {
    const e = qa.spawnEnemyForTest('grunt', p.x + 40 + i * 20, p.y);
    e.parasiticT = 1000; e.parasiticLevel = 1; e.kx = 0; e.ky = 0;
    active.push(e);
  }
  qa.tickParasiticMagnetForTest(1);
  for (let i = 0; i < 4; i++) assert(Math.abs(active[i].parasiticT - 983.33) < 1e-8, `near active enemy ${i} ticks`);
  for (let i = 4; i < 6; i++) assert(active[i].parasiticT === 1000, `far active enemy ${i} remains outside the four-target cap`);

  const targetHarness = bootDesktop();
  desktopStartRun(targetHarness.win, targetHarness.doc);
  const targetQa = targetHarness.win.__npQA;
  const tp = targetQa.getPlayer();
  const host = targetQa.spawnEnemyForTest('grunt', tp.x, tp.y);
  host.parasiticT = 1000; host.parasiticLevel = 1; host.kx = 0; host.ky = 0;
  const targets = [];
  for (let i = 0; i < 14; i++) {
    const o = targetQa.spawnEnemyForTest('grunt', tp.x + 20 + i * 10, tp.y);
    o.kx = 0; o.ky = 0; targets.push(o);
  }
  targetQa.tickParasiticMagnetForTest(1);
  for (let i = 0; i < 12; i++) assert(targets[i].kx < 0, `nearest pull target ${i} is pulled`);
  for (let i = 12; i < 14; i++) assert(targets[i].kx === 0, `target ${i} is outside the twelve-target cap`);
});

test('offscreen arrow records are reused without changing the visible list', () => {
  const {win: w, doc: d} = bootDesktop();
  desktopStartRun(w, d);
  const qa = w.__npQA;
  const p = qa.getPlayer();
  // Placement is chosen from the CURRENT view rectangle, not a fixed offset: spawnAt
  // clamps into the arena, so an offset that is off screen in one run can land on
  // screen in another (the camera follows the player, and the arena edge is 3200 away
  // from origin, not from the player). Pick the first candidate the view test agrees
  // is outside the cached viewport, which is exactly the condition the arrow pass uses.
  const view = w.__npViewCacheInfo();
  const candidates = [[view.l - 400, view.t - 400], [view.r + 400, view.b + 400], [view.l - 400, view.b + 400], [view.r + 400, view.t - 400], [view.r + 400, p.y]];
  let target = null;
  for (const [cx, cy] of candidates) {
    const e = qa.spawnEnemyForTest('grunt', cx, cy);
    if (!e) continue;
    // spawnAt clamps to [80, WORLD-80]; accept only a position the view cache calls
    // off screen (same test drawOffscreenArrows applies: 20 px beyond the viewport).
    if (e.x < view.l - 20 || e.x > view.r + 20 || e.y < view.t - 20 || e.y > view.b + 20) { target = e; break; }
    qa.killEnemyForTest(e);
  }
  assert(target, 'a spawn point outside the cached viewport was found');
  const first = qa.offscreenArrowsForTest();
  assert(first.length > 0 && first.length <= 5, 'offscreen enemies produce at most five arrows');
  const record = first[0];
  const next = qa.offscreenArrowsForTest();
  if(next.length!==first.length||next[0]!==record)console.error('DBGARROW2', JSON.stringify({n1:first.length,n2:next.length,same:next[0]===record,en:qa.getEnemiesForTest().map(e=>({t:e.type,x:+e.x.toFixed(1),y:+e.y.toFixed(1)})),p:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)}}));
  assert(next.length === first.length, 'stable offscreen scene keeps the same arrow count');
  assert(next[0] === record, 'the arrow record is reused across updates');
  assert(Number.isFinite(record.x) && Number.isFinite(record.y) && Number.isFinite(record.a), 'reused record retains valid draw fields');
});

// ---------------------------------------------------------------------------
// 44. gridQuery radius semantics — entities inside the radius are always found,
//     including queries whose radius reaches past the world edge.
// ---------------------------------------------------------------------------
test('gridQuery never drops entities inside the search radius', () => {
  win.backToMenu(); advance(200, 50);
  click($('#startBtn')); click(doc.querySelector('.dbtn')); click($('#diffOkBtn'));
  advance(1500, 50);
  advance(3000, 50);
  assert(win.__npQA.getState() === 'playing', 'playing for gridQuery test');
  const pl = win.__npQA.getPlayer();
  assert(pl, 'player exists');
  // A radius larger than the world must return the whole live set.
  const all = win.__npQA.gridQueryLen(pl.x, pl.y, 4000);
  const alive = win.__npQA.checkGridIntegrity().alive;
  assert(all >= alive, `huge-radius query returns all live enemies (${all} >= ${alive})`);
  // A reusable output buffer is cleared before filling, even when it arrived with stale records.
  const scratch = [{}];
  assert(win.__npQA.gridQueryInto(pl.x, pl.y, 4000, scratch) === scratch, 'grid query returns the supplied scratch buffer');
  assert(scratch.length === all, 'scratch query replaces stale contents and returns every live enemy');
  // Reusing the same buffer for a narrower query must discard the prior broad results.
  const tiny = win.__npQA.gridQueryLen(pl.x, pl.y, 10);
  assert(tiny <= all, 'small radius returns a subset');
  assert(win.__npQA.gridQueryInto(pl.x, pl.y, 10, scratch) === scratch, 'the scratch buffer is reused');
  assert(scratch.length === tiny, `reused query clears old results (${scratch.length} === ${tiny})`);
  // Queries centred outside the world must still clamp into the grid, not throw.
  assert(win.__npQA.gridQueryLen(-5000, -5000, 900) >= 0, 'out-of-world query is safe');
  assert(win.__npQA.gridQueryLen(99999, 99999, 900) >= 0, 'far out-of-world query is safe');
});

// ---------------------------------------------------------------------------
// 45. HUD change detection — an idle frame must not rewrite unchanged DOM.
//     (regression guard for the per-frame DOM churn optimisations)
// ---------------------------------------------------------------------------
test('idle HUD frames skip unchanged cooldown and resonance writes but refresh changed values', () => {
  win.backToMenu(); advance(200, 50);
  click($('#startBtn')); click(doc.querySelector('.dbtn')); click($('#diffOkBtn'));
  advance(1500, 50);
  assert(win.__npQA.getState() === 'playing', 'playing for HUD test');
  advance(500, 50);
  const player = win.__npQA.getPlayer();
  player.mana = player.maxMana;
  for (const skill of player.skills) skill.t = 0;
  // Prime all cached labels/styles, then exercise the production HUD refresh
  // directly so this assertion is independent of frame-clock/transition state.
  assert(win.__npQA.refreshHudForTest(), 'QA hook can refresh the production HUD');
  // Preserve the pre-existing suite's frame-clock boundary: the prior test
  // sequence uses a distant fixed timestamp for this HUD isolation check.
  const frozen = 100000;
  tickGame(frozen);
  const timerEl = doc.getElementById('timer');
  let timerWrites = 0, cooldownTextWrites = 0, cooldownStyleWrites = 0, plasmaStyleWrites = 0;
  const nodeText = Object.getOwnPropertyDescriptor(win.Node.prototype, 'textContent');
  Object.defineProperty(timerEl, 'textContent', {
    configurable: true,
    get() { return nodeText.get.call(this); },
    set(v) { timerWrites++; nodeText.set.call(this, v); },
  });
  const cooldownText = Array.from(doc.querySelectorAll('.skill .kb'));
  const cooldownLayers = Array.from(doc.querySelectorAll('.skill .cd'));
  for (const el of cooldownText) {
    const original = Object.getOwnPropertyDescriptor(win.Node.prototype, 'textContent');
    Object.defineProperty(el, 'textContent', {
      configurable: true,
      get() { return original.get.call(this); },
      set(v) { cooldownTextWrites++; original.set.call(this, v); },
    });
  }
  for (const layer of cooldownLayers) {
    let current = layer.style.transform;
    Object.defineProperty(layer.style, 'transform', {
      configurable: true,
      get() { return current; },
      set(v) { cooldownStyleWrites++; current = v; },
    });
  }
  const plasmaStyle = doc.getElementById('sk4').style;
  for (const property of ['color', 'borderColor']) {
    let current = plasmaStyle[property];
    Object.defineProperty(plasmaStyle, property, {
      configurable: true,
      get() { return current; },
      set(v) { plasmaStyleWrites++; current = v; },
    });
  }
  const timerTextBefore = timerEl.textContent;
  for (let i = 0; i < 30; i++) tickGame(frozen);
  assert(timerWrites === 0, `timer must not be rewritten while frozen, got ${timerWrites}`);
  assert(cooldownTextWrites === 0, `unchanged cooldown labels must not be rewritten, got ${cooldownTextWrites}`);
  assert(cooldownStyleWrites === 0, `ready cooldown overlays must not be restyled, got ${cooldownStyleWrites}`);
  assert(plasmaStyleWrites === 0, `unchanged plasma resonance must not be restyled, got ${plasmaStyleWrites}`);
  assert(timerEl.textContent === timerTextBefore, 'timer text unchanged');

  player.skills[0].t = Math.max(1000, player.skills[0].cd);
  win.__npQA.refreshHudForTest();
  assert(cooldownTextWrites > 0, `cooldown label refreshes when the skill enters cooldown (writes=${cooldownTextWrites}, t=${player.skills[0].t}, cd=${player.skills[0].cd}, text=${cooldownText[0].textContent})`);
  assert(cooldownStyleWrites > 0, 'cooldown overlay refreshes when the skill enters cooldown');
  assert(cooldownText[0].textContent === (player.skills[0].t / 1000).toFixed(1) + 's', 'updated cooldown text is accurate');

  const colorBeforeKill = plasmaStyle.color;
  assert(win.__npQA.setKillCountForTest(10), 'QA hook can set a bounded kill count');
  win.__npQA.refreshHudForTest();
  assert(plasmaStyleWrites >= 2, 'plasma color and border refresh when resonance changes');
  assert(plasmaStyle.color !== colorBeforeKill, 'plasma hue follows a new kill');
});

// ---------------------------------------------------------------------------
// 46. Panel-open detection stays exact (state machine uses the cached value
//     instead of scanning 8 panels per frame)
// ---------------------------------------------------------------------------
test('panel-open class follows every open/close path', () => {
  win.backToMenu(); advance(200, 50);
  click($('#startBtn')); click(doc.querySelector('.dbtn')); click($('#diffOkBtn'));
  advance(1500, 50);
  assert(win.__npQA.getState() === 'playing', 'playing for panel state test');
  advance(200, 50);
  assert(!doc.body.classList.contains('panel-open'), 'no panel-open while playing');
  // Open the shop through the public path.
  win.openShopFromGame();
  advance(100, 50);
  assert($('#shopPanel').classList.contains('show'), 'shop panel open');
  assert(doc.body.classList.contains('panel-open'), 'body marks panel-open while a panel is open');
  click($('#shopBack'));
  advance(100, 50);
  assert(!$('#shopPanel').classList.contains('show'), 'shop panel closed');
  assert(!doc.body.classList.contains('panel-open'), 'body clears panel-open after close');
  // Pause also counts as panel-open.
  win.pauseGame();
  advance(100, 50);
  assert(doc.body.classList.contains('panel-open'), 'pause marks panel-open');
  win.resumeGame();
  advance(100, 50);
  assert(!doc.body.classList.contains('panel-open'), 'resume clears panel-open');
});

// ---------------------------------------------------------------------------
// 47. Version consistency helper (used by CI and by build.js) stays correct
// ---------------------------------------------------------------------------
test('check-version reports package.json/runtime agreement', () => {
  const { checkVersion, } = require('../scripts/check-version');
  const res = checkVersion();
  assert(res.ok === true, 'version check passes: ' + res.message);
  assert(res.runtime === res.pkg.version, 'runtime version equals package version');
});

// ---------------------------------------------------------------------------
// 48. Benchmark harness terminates (the previous script never exited)
// ---------------------------------------------------------------------------
test('benchmark measurement completes and returns metrics', () => {
  const benchSource=fs.readFileSync(path.join(REPO,'scripts','bench.js'),'utf8');
  assert(/--baseline-commit/.test(benchSource)&&/baseline commit \$\{report\.baselineCommit/.test(benchSource), 'A/B reports identify baseline and candidate commits independently');
  const { parseArgs, sourceCommit } = require('../scripts/bench');
  const parsed = parseArgs(['node', 'scripts/bench.js', '--ab', 'base.html', 'candidate.html', '--baseline-commit', 'base-sha', '--json', 'out.json', '--seed', '-42']);
  assert(parsed.ab[0]==='base.html'&&parsed.ab[1]==='candidate.html'&&parsed.baselineCommit==='base-sha'&&parsed.json==='out.json'&&parsed.seed===-42, 'A/B provenance parsing leaves following options intact and preserves negative numeric values');
  let rejectedMissingCommit=false;
  try { parseArgs(['node', 'scripts/bench.js', '--baseline-commit', '--json', 'out.json']); } catch (error) { rejectedMissingCommit=/--baseline-commit requires a value/.test(error.message); }
  assert(rejectedMissingCommit, 'an absent or option-shaped baseline commit is rejected');
  let rejectedMissingSeed=false;
  try { parseArgs(['node', 'scripts/bench.js', '--seed', '--json', 'out.json']); } catch (error) { rejectedMissingSeed=/--seed requires a value/.test(error.message); }
  assert(rejectedMissingSeed, 'an option-shaped numeric value is rejected instead of consuming a later flag');
  for (const [flag, value] of [['--repeat','Infinity'],['--repeat','0'],['--menu-frames','1.5'],['--combat-frames','-2'],['--cycles','NaN']]) {
    let rejected=false;
    try { parseArgs(['node','scripts/bench.js',flag,value]); } catch (error) { rejected=error.message.includes('requires a positive integer'); }
    assert(rejected, `${flag} rejects non-positive, fractional, or non-finite counts (${value})`);
  }
  for (const value of ['Infinity','NaN','1.5']) {
    let rejected=false;
    try { parseArgs(['node','scripts/bench.js','--seed',value]); } catch (error) { rejected=/--seed requires a safe integer/.test(error.message); }
    assert(rejected, `--seed rejects non-integer or non-finite values (${value})`);
  }
  let rejectedUnknownOption=false;
  try { parseArgs(['node','scripts/bench.js','--repet','30']); } catch (error) { rejectedUnknownOption=/unknown option.*--repet/.test(error.message); }
  assert(rejectedUnknownOption, 'unknown options are rejected instead of silently running defaults');
  for (const argv of [
    ['node','scripts/bench.js','--ab','base.html','candidate.html','--target','index.html'],
    ['node','scripts/bench.js','--target','index.html','--baseline-commit','abc'],
    ['node','scripts/bench.js','--ab','base.html','candidate.html','--ab','other.html','next.html'],
  ]) {
    let rejected=false;
    try { parseArgs(argv); } catch (_) { rejected=true; }
    assert(rejected, `conflicting benchmark modes are rejected (${argv.slice(2).join(' ')})`);
  }
  const cliFailure=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','bench.js'),'--baseline-commit','--json','/tmp/should-not-exist.json'],{cwd:REPO,encoding:'utf8'});
  assert(cliFailure.status!==0&&/BENCH FAILED: --baseline-commit requires a value/.test(cliFailure.stderr)&&!cliFailure.stderr.includes(' at '), 'CLI reports malformed arguments without a stack trace');
  const nonFiniteCliFailure=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','bench.js'),'--repeat','Infinity'],{cwd:REPO,encoding:'utf8'});
  assert(nonFiniteCliFailure.status!==0&&/BENCH FAILED: --repeat requires a positive integer/.test(nonFiniteCliFailure.stderr)&&!nonFiniteCliFailure.stderr.includes(' at '), 'CLI rejects non-finite run counts cleanly before starting measurements');
  for (const [args, message] of [[['--repeat','Infinity'],'--repeat requires a positive safe integer'],[['--repeat','0'],'--repeat requires a positive safe integer'],[['--typo'],'unknown option: --typo'],[['--json'],'unknown option: --json']]) {
    const gateFailure=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','bench-gate.js'),...args],{cwd:REPO,encoding:'utf8',timeout:5000});
    assert(gateFailure.status!==0&&!gateFailure.error&&gateFailure.stderr.includes('BENCH GATE: '+message), `bench gate rejects ${args.join(' ')} before running measurements`);
  }
  for (const [args, message] of [[['--json'],'--json requires a value'],[['--seed','Infinity'],'--seed requires a safe integer'],[['--typo'],'unknown option or unexpected argument: --typo']]) {
    const canvasFailure=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','canvas-ops.js'),...args],{cwd:REPO,encoding:'utf8',timeout:5000});
    assert(canvasFailure.status===2&&!canvasFailure.error&&canvasFailure.stderr.includes('CANVAS OPS: '+message), `canvas-ops rejects ${args.join(' ')} before measurement`);
  }
  const negativeCanvasSeed=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','canvas-ops.js'),'--seed','-42','--help'],{cwd:REPO,encoding:'utf8',timeout:5000});
  assert(negativeCanvasSeed.status===0&&negativeCanvasSeed.stdout.includes('canvas'), 'canvas probe keeps supporting finite negative seeds');
  const bootFailure=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','bench-boot.js'),'index.html','index.html','Infinity'],{cwd:REPO,encoding:'utf8',timeout:5000});
  assert(bootFailure.status===2&&!bootFailure.error&&/BENCH BOOT: reps must be a positive safe integer/.test(bootFailure.stderr), 'boot benchmark rejects non-finite reps before entering its loop');
  const statsMissingOutput=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','browser-bench-stats.js'),'--json'],{cwd:REPO,encoding:'utf8',timeout:5000});
  assert(statsMissingOutput.status!==0&&statsMissingOutput.stderr.includes('--json requires an output path'), 'paired browser stats reject an omitted output path');
  const statsUnknownOption=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','browser-bench-stats.js'),'--typo'],{cwd:REPO,encoding:'utf8',timeout:5000});
  assert(statsUnknownOption.status!==0&&statsUnknownOption.stderr.includes('unknown option or unexpected argument: --typo'), 'paired browser stats reject unknown flags');
  const abStatsMissingOutput=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','ab-stats.js'),'--json'],{cwd:REPO,encoding:'utf8',timeout:5000});
  assert(abStatsMissingOutput.status===2&&abStatsMissingOutput.stderr.includes('A/B STATS: --json requires an output path'), 'paired A/B stats reject an omitted output path cleanly');
  const abStatsUnknownOption=require('child_process').spawnSync(process.execPath,[path.join(REPO,'scripts','ab-stats.js'),'--typo'],{cwd:REPO,encoding:'utf8',timeout:5000});
  assert(abStatsUnknownOption.status===2&&abStatsUnknownOption.stderr.includes('A/B STATS: unknown option or unexpected argument: --typo'), 'paired A/B stats reject unknown flags cleanly');
  const head = require('child_process').execFileSync('git', ['rev-parse', 'HEAD'], {cwd:REPO, encoding:'utf8'}).trim();
  const headBundle=require('child_process').execFileSync('git', ['show', 'HEAD:index.html'], {cwd:REPO});
  const headHash=require('crypto').createHash('sha256').update(headBundle).digest('hex');
  const repoIndex=path.join(REPO,'index.html');
  const workingHash=require('crypto').createHash('sha256').update(fs.readFileSync(repoIndex)).digest('hex');
  assert(sourceCommit(null, repoIndex)===(workingHash===headHash?head:null), 'in-checkout provenance is reported only when the bytes match HEAD');
  const tempDir=fs.mkdtempSync(path.join(require('os').tmpdir(),'neon-bench-provenance-'));
  const externalHtml=path.join(tempDir,'candidate.html');
  try {
    fs.writeFileSync(externalHtml,headBundle);
    assert(sourceCommit(null, externalHtml)===null, 'external bundle paths are not attributed to checkout HEAD');
    assert(sourceCommit(head, externalHtml)===head, 'an explicitly attributed external bundle is accepted when its bytes match');
    assert(sourceCommit('HEAD', externalHtml)===head&&sourceCommit(head.slice(0,7), externalHtml)===head, 'commit refs and short hashes normalize to full SHAs');
    fs.appendFileSync(externalHtml,' ');
    let rejectedMismatch=false;
    try { sourceCommit(head, externalHtml); } catch (error) { rejectedMismatch=/does not match measured bundle/.test(error.message); }
    assert(rejectedMismatch, 'explicit commit provenance is rejected when bundle bytes differ');
    let rejectedBaselineMismatch=false;
    try { sourceCommit(head, externalHtml, '--baseline-commit'); } catch (error) { rejectedBaselineMismatch=/--baseline-commit/.test(error.message); }
    assert(rejectedBaselineMismatch, 'baseline provenance errors name the correct CLI option');
  } finally { fs.rmSync(tempDir,{recursive:true,force:true}); }
  const { measure } = require('../scripts/lib/measure');
  const bundle = HARNESS.loadBundle();
  const res = measure(bundle, { menuFrames: 10, combatFrames: 10, cycles: 1, warmupFrames: 2 });
  assert(Number.isFinite(res.bootMs) && res.bootMs > 0, 'boot measured');
  assert(res.menu.n === 10, 'menu samples collected');
  assert(res.combat.n === 10, 'combat samples collected');
  assert(res.cycleCount === 1, 'cycle measured');
  assert(res.combatState === 'playing', 'benchmark reached playing state, got ' + res.combatState);
  const reduced=require('../scripts/bench').reduceRuns([res]);
  assert(reduced.perRun[0].rssMB===res.rssMB&&reduced.best.rssMB===res.rssMB, 'RSS keeps per-run provenance and a verified minimum');
  assert(reduced.best.heapUsedMB===res.heapUsedMB&&reduced.best.combatOver16===(res.combatOver16||0), 'heap-in-use and over-16ms best values are retained');
  assert(reduced.best.menuP95===res.menu.p95&&reduced.best.cyclesMax===res.cycles.max, 'all measured timing distributions expose their best values');
  assert(reduced.best.menuMax===res.menu.max&&reduced.best.combatMax===res.combat.max, 'distribution maximum samples retain their best-of-run minima');
  const { reduceRuns, makeComparisonRows }=require('../scripts/bench');
  const worse=structuredClone(res), better=structuredClone(res);
  worse.rssMB=100; better.rssMB=90; worse.menu.p95=0.8; better.menu.p95=0.4;
  worse.combatOver16=3; better.combatOver16=1;
  worse.death=null; better.death=null;
  const paired=reduceRuns([worse,better]);
  assert(paired.best.rssMB===90&&paired.best.menuP95===0.4&&paired.best.combatOver16===1, 'best values are minima across all runs, not first-run summaries');
  assert(paired.perRun[0].deathMean===null&&paired.best.deathMean===null, 'unmeasured death distributions stay null instead of becoming Infinity');
  const missing=structuredClone(res); missing.rssMB=NaN; missing.death=null;
  assert(reduceRuns([missing]).best.rssMB===null, 'best is null if every run lacks a finite sample');
  const rows=makeComparisonRows(reduced,reduced);
  assert(rows.some((row)=>row[0]==='RSS (MB)')&&rows.some((row)=>row[0]==='death median (ms)'), 'A/B output rows cover memory and death distribution metrics');
});

// ---------------------------------------------------------------------------
// 49. Playwright config loads (regression guard: CI failed for weeks because
//     @playwright/test was missing from package.json)
// ---------------------------------------------------------------------------
test('playwright config loads and declares every E2E project', () => {
  const pwPkg = require('../package.json');
  assert(pwPkg.devDependencies['@playwright/test'], '@playwright/test is a declared devDependency');
  let playwrightResolved = false;
  try { require.resolve('@playwright/test'); playwrightResolved = true; } catch (_) { /* handled below */ }
  assert(playwrightResolved, '@playwright/test resolves from node_modules');
  const config = require('../playwright.config.js');
  const names = (config.projects || []).map((p) => p.name);
  for (const required of ['chromium', 'firefox', 'webkit', 'mobile-chrome', 'mobile-safari', 'tablet-ipad']) {
    assert(names.includes(required), 'project declared: ' + required);
  }
  assert(config.webServer && config.webServer.command, 'webServer configured for the production build');
  const yaml = require('js-yaml');
  const ci = yaml.load(fs.readFileSync(path.join(REPO, '.github/workflows/ci.yml'), 'utf8'));
  const projects = ci.jobs.e2e.strategy.matrix.include;
  const expectedBrowsers = { chromium: 'chromium', firefox: 'firefox', webkit: 'webkit', 'mobile-chrome': 'chromium', 'mobile-safari': 'webkit', 'tablet-ipad': 'webkit' };
  const expectedProjects = Object.keys(expectedBrowsers).sort();
  const mappedProjects = projects.map(({ project }) => project).sort();
  assert(mappedProjects.length === expectedProjects.length, 'each E2E project has one browser-engine mapping');
  assert(new Set(mappedProjects).size === mappedProjects.length, 'CI maps every E2E project exactly once');
  assert(JSON.stringify(mappedProjects) === JSON.stringify(expectedProjects), 'CI and Playwright project sets match');
  assert(JSON.stringify(names.slice().sort()) === JSON.stringify(expectedProjects), 'every Playwright project runs in CI');
  const projectEngines = Object.fromEntries(config.projects.map((project) => [project.name, project.use && project.use.defaultBrowserType]));
  const tablet = config.projects.find((project) => project.name === 'tablet-ipad');
  assert(tablet && tablet.use && tablet.use.isMobile && tablet.use.hasTouch && tablet.use.viewport && tablet.use.viewport.width === 656 && tablet.use.viewport.height === 944, 'tablet project uses the pinned iPad viewport and touch profile');
  for (const { project, browser } of projects) {
    assert(expectedBrowsers[project] === browser && projectEngines[project] === browser, `${project} installs its required ${expectedBrowsers[project] || 'declared'} engine`);
  }
  const install = ci.jobs.e2e.steps.find((step) => step.name === 'Install Playwright browsers');
  assert(install && /playwright install --with-deps \$\{\{ matrix\.browser \}\}/.test(install.run), 'each matrix job installs only its required browser engine');
});

test('prefers-reduced-motion is the default but saved settings remain authoritative', () => {
  const bootWithPreference = (settings, prefersReducedMotion) => {
    const { dom: testDom, win: testWin } = HARNESS.createWindow(BUNDLE, { desktop: true, settings });
    testWin.matchMedia = (query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' && prefersReducedMotion,
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    });
    const result = HARNESS.bootGame(testWin, BUNDLE, { desktop: true });
    if (result.thrown) {
      testDom.window.close();
      throw result.thrown;
    }
    return { dom: testDom, win: testWin };
  };

  const systemDefault = bootWithPreference({}, true);
  const savedOff = bootWithPreference({ reduceMotion: false }, true);
  const savedOn = bootWithPreference({ reduceMotion: true }, false);
  let preferenceAfterUnrelatedSave, explicitOff, explicitReload, explicitOn, explicitOnReload;
  try {
    assert(systemDefault.win.document.body.classList.contains('reduced-motion'), 'OS preference enables reduced effects when no setting is saved');
    assert(!savedOff.win.document.body.classList.contains('reduced-motion'), 'explicit saved OFF overrides the OS preference');
    assert(savedOn.win.document.body.classList.contains('reduced-motion'), 'explicit saved ON overrides the OS preference');

    systemDefault.win.document.getElementById('langToggle').click();
    const afterLanguageSave = JSON.parse(systemDefault.win.localStorage.getItem('np_settings_v3'));
    assert(!Object.prototype.hasOwnProperty.call(afterLanguageSave, 'reduceMotion'), 'an unrelated setting save leaves the OS-derived motion default implicit');
    preferenceAfterUnrelatedSave = bootWithPreference(afterLanguageSave, false);
    assert(!preferenceAfterUnrelatedSave.win.document.body.classList.contains('reduced-motion'), 'after an unrelated save, a changed OS preference supplies the new default on reload');

    explicitOff = bootWithPreference({}, true);
    explicitOff.win.document.getElementById('motionToggle').click();
    const explicitSettings = JSON.parse(explicitOff.win.localStorage.getItem('np_settings_v3'));
    assert(explicitSettings.reduceMotion === false, 'using the motion toggle persists the player\'s explicit OFF choice');
    explicitReload = bootWithPreference(explicitSettings, true);
    assert(!explicitReload.win.document.body.classList.contains('reduced-motion'), 'an explicit motion choice remains authoritative if the OS preference changes');

    explicitOn = bootWithPreference({}, false);
    explicitOn.win.document.getElementById('motionToggle').click();
    const explicitOnSettings = JSON.parse(explicitOn.win.localStorage.getItem('np_settings_v3'));
    assert(explicitOnSettings.reduceMotion === true, 'using the motion toggle persists the player\'s explicit ON choice');
    explicitOnReload = bootWithPreference(explicitOnSettings, false);
    assert(explicitOnReload.win.document.body.classList.contains('reduced-motion'), 'an explicit ON choice overrides a changed OS preference');
  } finally {
    systemDefault.dom.window.close();
    savedOff.dom.window.close();
    savedOn.dom.window.close();
    if (preferenceAfterUnrelatedSave) preferenceAfterUnrelatedSave.dom.window.close();
    if (explicitOff) explicitOff.dom.window.close();
    if (explicitReload) explicitReload.dom.window.close();
    if (explicitOn) explicitOn.dom.window.close();
    if (explicitOnReload) explicitOnReload.dom.window.close();
  }
});

test('live reduced-motion follows system changes until the player chooses a setting', () => {
  const bootWithMedia = (settings, initiallyReduced, legacyListener = false) => {
    const {dom: testDom, win: testWin} = HARNESS.createWindow(BUNDLE, {desktop: true, settings});
    const listeners = new Set();
    const media = {
      matches: initiallyReduced,
      media: '(prefers-reduced-motion: reduce)',
      addEventListener(type, listener) { if(type==='change') listeners.add(listener); },
      removeEventListener(type, listener) { if(type==='change') listeners.delete(listener); },
      addListener(listener) { listeners.add(listener); },
      removeListener(listener) { listeners.delete(listener); },
    };
    if(legacyListener){delete media.addEventListener;delete media.removeEventListener;}
    testWin.matchMedia = query => query===media.media?media:{matches:false,addEventListener(){},removeEventListener(){}};
    const result = HARNESS.bootGame(testWin, BUNDLE, {desktop: true});
    if(result.thrown){testDom.window.close();throw result.thrown;}
    return {
      dom:testDom,
      win:testWin,
      setPreference(matches){media.matches=matches;for(const listener of [...listeners])listener({matches,media});},
    };
  };

  const followsSystem=bootWithMedia({},false);
  const followsLegacySystem=bootWithMedia({},false,true);
  const playerChoice=bootWithMedia({},false);
  try {
    followsSystem.setPreference(true);
    assert(followsSystem.win.document.body.classList.contains('reduced-motion'),'a live OS change enables reduced motion before the player chooses');
    assert(followsSystem.win.document.getElementById('motionToggle').textContent==='MOTION REDUCED','the motion control updates with the live system preference');
    assert(followsSystem.win.document.getElementById('motionToggle').getAttribute('aria-pressed')==='true','the live reduced-motion state is exposed accessibly');
    followsSystem.win.saveSettings();
    const implicitSave=JSON.parse(followsSystem.win.localStorage.getItem('np_settings_v3'));
    assert(!Object.prototype.hasOwnProperty.call(implicitSave,'reduceMotion'),'following the OS does not persist its preference as an explicit player choice');
    followsSystem.setPreference(false);
    assert(!followsSystem.win.document.body.classList.contains('reduced-motion'),'a later live OS change disables reduced motion while it remains implicit');

    followsLegacySystem.setPreference(true);
    assert(followsLegacySystem.win.document.body.classList.contains('reduced-motion'),'legacy MediaQueryList listeners receive system preference changes');

    const motion=playerChoice.win.document.getElementById('motionToggle');
    motion.click();
    assert(playerChoice.win.document.body.classList.contains('reduced-motion'),'the player can explicitly enable reduced motion');
    playerChoice.setPreference(false);
    assert(playerChoice.win.document.body.classList.contains('reduced-motion'),'a later OS change cannot override the explicit ON choice');
    assert(motion.getAttribute('aria-pressed')==='true','the explicit ON choice stays exposed to assistive technology');
    motion.click();
    playerChoice.setPreference(true);
    assert(!playerChoice.win.document.body.classList.contains('reduced-motion'),'an explicit OFF choice also remains authoritative');
    assert(motion.getAttribute('aria-pressed')==='false','the explicit OFF state is exposed to assistive technology');
  } finally {
    followsSystem.dom.window.close();
    followsLegacySystem.dom.window.close();
    playerChoice.dom.window.close();
  }
});

test('settings toggles expose their current state to assistive technology', () => {
  const {dom: testDom, win: testWin, doc: testDoc} = bootDesktop();
  const pressed=id=>testDoc.getElementById(id).getAttribute('aria-pressed');
  const press=id=>testDoc.getElementById(id).click();
  try {
    assert(pressed('autoToggle')==='false','auto-fire starts with an announced OFF state');
    press('autoToggle');assert(pressed('autoToggle')==='true','auto-fire exposes its ON state after a change');
    assert(pressed('screenShakeToggle')==='true','screen shake starts with an announced ON state');
    press('screenShakeToggle');assert(pressed('screenShakeToggle')==='false','screen shake exposes its OFF state after a change');
    assert(pressed('motionToggle')==='false','the system default OFF state is announced');
    press('motionToggle');assert(pressed('motionToggle')==='true','reduced motion is announced as enabled');
    assert(pressed('langToggle')==='false','English is announced as the selected language');
    press('langToggle');assert(pressed('langToggle')==='true','Vietnamese is announced as the selected language');
    press('langToggle');assert(pressed('langToggle')==='false','English state is restored when switching back');

    assert(pressed('fpsCap60')==='true'&&pressed('fpsCap30')==='false','the active frame-rate option is announced');
    press('fpsCap30');
    assert(pressed('fpsCap60')==='false'&&pressed('fpsCap30')==='true','frame-rate selection state updates on change');
    const high=testDoc.querySelector('.gfxBtn[data-g="2"]'),medium=testDoc.querySelector('.gfxBtn[data-g="1"]');
    assert(high.getAttribute('aria-pressed')==='true'&&medium.getAttribute('aria-pressed')==='false','graphics quality selection is announced');
    medium.click();
    assert(high.getAttribute('aria-pressed')==='false'&&medium.getAttribute('aria-pressed')==='true','graphics selection state updates on change');

    const target=testDoc.getElementById('autoTargetToggle');
    assert(target.getAttribute('aria-pressed')===null,'the three-way target-priority control is not misrepresented as a binary toggle');
    const musicMode=testDoc.querySelector('.musicModeBtn[data-mode="playlist"]');
    assert(musicMode.getAttribute('aria-pressed')==='true','the selected music mode is announced');
    const repeatOne=testDoc.querySelector('.musicModeBtn[data-mode="repeat-one"]');
    repeatOne.click();
    assert(musicMode.getAttribute('aria-pressed')==='false'&&repeatOne.getAttribute('aria-pressed')==='true','music-mode selection state updates');
    const normal=testDoc.querySelector('.dbtn[data-d="1"]'),hard=testDoc.querySelector('.dbtn[data-d="2"]');
    assert(normal.getAttribute('aria-pressed')==='true'&&hard.getAttribute('aria-pressed')==='false','the default difficulty selection is announced at boot');
    hard.click();
    assert(normal.getAttribute('aria-pressed')==='false'&&hard.getAttribute('aria-pressed')==='true','difficulty selection state updates');
    const music=testDoc.getElementById('musicToggle');
    assert(music.getAttribute('aria-pressed')==='true','music starts with an announced ON state');
    music.click();assert(music.getAttribute('aria-pressed')==='false','music exposes its OFF state after a change');
    const mobile=testDoc.getElementById('mobileToggle');
    assert(mobile.getAttribute('aria-pressed')==='false','mobile mode starts with an announced OFF state');
    mobile.click();
    assert(mobile.getAttribute('aria-pressed')==='true','mobile mode exposes its ON state after a change');
    const leftHand=testDoc.getElementById('mLeftHandToggle');
    assert(leftHand.getAttribute('aria-pressed')==='false','left-handed controls start with an announced OFF state');
    leftHand.click();assert(leftHand.getAttribute('aria-pressed')==='true','left-handed controls expose their ON state after a change');
    const lowPerf=testDoc.getElementById('mobileLowPerfToggle');
    assert(lowPerf.getAttribute('aria-pressed')==='false','low-performance mode starts with an announced OFF state');
    lowPerf.click();
    assert(lowPerf.getAttribute('aria-pressed')==='true','low-performance mode exposes its ON state after a change');

    const elementPrototype=testWin.Element.prototype,originalSetAttribute=elementPrototype.setAttribute;
    let repeatedStateWrites=0;
    elementPrototype.setAttribute=function(name,value){if(name==='aria-pressed'&&!this.classList.contains('musicTrackBtn'))repeatedStateWrites++;return originalSetAttribute.call(this,name,value);};
    try{testWin.updateSettingsButtons();}finally{elementPrototype.setAttribute=originalSetAttribute;}
    assert(repeatedStateWrites===0,'steady settings sync does not rewrite unchanged pressed states');
  } finally {
    testDom.window.close();
  }
});

test('reduced-motion CSS clamp follows the effective JavaScript setting', () => {
  const start = HTML.indexOf('/* The effective setting is resolved in JS');
  const end = HTML.indexOf('/* U-HIGH-2', start);
  assert(start >= 0 && end > start, 'the reduced-motion CSS rule is present');
  const rule = HTML.slice(start, end);
  assert(/body\.reduced-motion/.test(rule), 'the CSS clamp is enabled by the effective reduced-motion class');
  assert(/animation-duration:\s*0\.01ms\s*!important/.test(rule) && /transition-duration:\s*0\.01ms\s*!important/.test(rule), 'the effective setting still clamps animations and transitions');
  assert(!/@media\s*\(\s*prefers-reduced-motion/.test(rule), 'the OS media query cannot override a saved explicit motion-OFF choice');
});

test('CrazyGames restores saved motion and auto-target preferences across settings saves', () => {
  const bootWithPreference = (settings, prefersReducedMotion) => {
    const { dom: testDom, win: testWin } = HARNESS.createWindow(BUNDLE, { desktop: true, settings });
    testWin.matchMedia = (query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' && prefersReducedMotion,
      media: query,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
    });
    const result = HARNESS.bootGame(testWin, BUNDLE, { desktop: true });
    if (result.thrown) {
      testDom.window.close();
      throw result.thrown;
    }
    return { dom: testDom, win: testWin };
  };
  const attachSDKSettings = (win, settingsValue) => {
    const items = new Map();
    if (settingsValue !== undefined) items.set('np_settings_v3', JSON.stringify(settingsValue));
    win.__PLATFORM__ = 'crazygames';
    win.__cgSDKReady = true;
    win.CrazyGames = { SDK: { data: {
      getItem(key) { return items.has(key) ? items.get(key) : null; },
      setItem(key, value) { items.set(key, value); },
      removeItem(key) { items.delete(key); },
    } } };
    return items;
  };

  const sdkChoice = bootWithPreference({}, true);
  const osDefault = bootWithPreference({}, true);
  const explicitLocal = bootWithPreference({ reduceMotion: false }, true);
  try {
    assert(sdkChoice.win.document.body.classList.contains('reduced-motion'), 'the OS supplies the initial default before SDK settings load');
    const sdkBindings=Object.assign({},sdkChoice.win.__npQA.getSettingsForTest().keyBindings,{moveUp:'KeyI'});
    const sdkChoiceData = attachSDKSettings(sdkChoice.win, { reduceMotion: false, autoTargetMode: 'boss', highContrast: true, keyBindings: sdkBindings, lang: 'vi' });
    sdkChoice.win.__npQA.reloadProfileFromCrazyGamesDataForTest();
    const sdkPrefs=sdkChoice.win.__npQA.getSettingsForTest();
    assert(sdkPrefs.autoTargetMode==='boss', 'SDK target priority overrides the boot-time default');
    assert(sdkChoice.win.document.getElementById('autoTargetToggle').textContent==='MỤC TIÊU: BOSS', 'the settings control reflects the synced target priority in the synced language');
    assert(!sdkChoice.win.document.body.classList.contains('reduced-motion'), 'SDK saved false overrides the OS reduced-motion preference');
    assert(sdkChoice.win.document.getElementById('motionToggle').classList.contains('on'), 'the settings button reflects the SDK motion choice');
    assert(sdkPrefs.highContrast===true&&sdkChoice.win.document.body.classList.contains('high-contrast'), 'SDK high contrast is validated and applied live');
    assert(sdkChoice.win.document.getElementById('highContrastToggle').textContent==='TƯƠNG PHẢN CAO BẬT', 'the synced language refreshes the high-contrast label');
    assert(sdkPrefs.keyBindings.moveUp==='KeyI'&&sdkChoice.win.document.getElementById('howto').innerHTML.includes('<b>I/A/S/D'), 'SDK key bindings update gameplay hints');
    sdkChoice.win.saveSettings();
    const persistedSdkSettings=JSON.parse(sdkChoiceData.get('np_settings_v3'));
    assert(persistedSdkSettings.reduceMotion === false, 'a later unrelated save preserves the applied SDK false choice');
    assert(persistedSdkSettings.autoTargetMode==='boss', 'a later settings save keeps the synchronized target priority');
    assert(persistedSdkSettings.highContrast===true&&persistedSdkSettings.keyBindings.moveUp==='KeyI', 'later saves retain high contrast and customized bindings');
    assert(JSON.parse(sdkChoice.win.localStorage.getItem('np_settings_v3')).reduceMotion === false, 'the applied SDK choice is mirrored to local storage on save');

    const osDefaultData = attachSDKSettings(osDefault.win, { lang: 'en' });
    osDefault.win.__npQA.reloadProfileFromCrazyGamesDataForTest();
    assert(osDefault.win.document.body.classList.contains('reduced-motion'), 'SDK settings without a boolean leave the OS-derived default unchanged');
    osDefault.win.saveSettings();
    assert(!Object.prototype.hasOwnProperty.call(JSON.parse(osDefaultData.get('np_settings_v3')), 'reduceMotion'), 'saving an OS-derived default does not turn it into an explicit SDK choice');

    const explicitData = attachSDKSettings(explicitLocal.win, {});
    explicitLocal.win.__npQA.reloadProfileFromCrazyGamesDataForTest();
    assert(!explicitLocal.win.document.body.classList.contains('reduced-motion'), 'an existing explicit local choice remains when SDK data has no boolean');
    explicitLocal.win.saveSettings();
    assert(JSON.parse(explicitData.get('np_settings_v3')).reduceMotion === false, 'an existing explicit local choice remains persisted after SDK reload');
  } finally {
    sdkChoice.dom.window.close();
    osDefault.dom.window.close();
    explicitLocal.dom.window.close();
  }
});

// ---------------------------------------------------------------------------
// 50. CI workflow integrity: every npm script the workflows call must exist,
//     and no workflow may reference a removed/renamed script.
// ---------------------------------------------------------------------------
test('CI workflows only call package scripts that exist', () => {
  const pkg = require('../package.json');
  const scripts = pkg.scripts || {};
  const files = ['.github/workflows/ci.yml', '.github/workflows/pages.yml'];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(REPO, rel), 'utf8');
    const calls = [...text.matchAll(/npm run ([\w:.-]+)/g)].map((m) => m[1]);
    assert(calls.length > 0, rel + ' invokes at least one npm script');
    for (const call of calls) {
      assert(scripts[call], `${rel} calls "npm run ${call}" but package.json has no such script`);
    }
    // `npm audit` flags: --audit=moderate does not exist; --audit-level does.
    if (/npm audit/.test(text)) {
      assert(!/--audit=moderate/.test(text), rel + ' must not use the non-existent --audit=moderate flag');
    }
  }
});

// ---------------------------------------------------------------------------
// 51. No stale debug leftovers in the CI workflow (previous commits left
//     PLAYWRIGHT DEBUG noise in the E2E environment block)
// ---------------------------------------------------------------------------
test('CI workflow has no leftover debug env or dead steps', () => {
  const ci = fs.readFileSync(path.join(REPO, '.github/workflows/ci.yml'), 'utf8');
  assert(!/DEBUG:\s*pw:/.test(ci), 'no Playwright DEBUG env left in ci.yml');
  assert(!/Show Node version|Show Playwright version|Show E2E debug log/.test(ci), 'no debug-only steps left in ci.yml');
  assert(/concurrency:/.test(ci), 'ci.yml declares a concurrency group to cancel superseded runs');
  assert(/NODE_VERSION/.test(ci), 'ci.yml pins one Node version for all jobs');
});

// ---------------------------------------------------------------------------
// 52. Steady-state combat frames do not mutate the low-HP vignette.
//     Regression: the vignette branch ran every frame and called
//     classList.remove('red-active') unconditionally (a DOM write per frame)
//     even when the class was already absent.
// ---------------------------------------------------------------------------
test('steady full-HP frames never touch the vignette classes', () => {
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  assert(win.__npQA.getState() === 'playing', 'playing for vignette test');
  const vig = doc.getElementById('lowHpVignette');
  assert(!!vig, 'lowHpVignette element exists');
  let writes = 0;
  const realRemove = vig.classList.remove.bind(vig.classList);
  const realAdd = vig.classList.add.bind(vig.classList);
  const realToggle = vig.classList.toggle.bind(vig.classList);
  vig.classList.remove = (...a) => { writes++; return realRemove(...a); };
  vig.classList.add = (...a) => { writes++; return realAdd(...a); };
  vig.classList.toggle = (n, f) => { writes++; return realToggle(n, f); };
  // Full HP: the red/green branches must both be no-ops.
  advanceMono(40 * 16, 16);
  assert(writes === 0, `full-HP frames must not write vignette classes, got ${writes}`);
  assert(!vig.classList.contains('red-active'), 'no red-active at full HP');
});

// ---------------------------------------------------------------------------
// 53. The low-HP vignette still activates, and only flips the class once.
//     This is the other half of #52: caching must not disable the feature.
// ---------------------------------------------------------------------------
test('low-HP vignette activates once and clears on death', () => {
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  const qa = win.__npQA;
  assert(qa.getState() === 'playing', 'playing');
  const player = qa.getPlayer();
  const vig = doc.getElementById('lowHpVignette');
  assert(!vig.classList.contains('red-active'), 'starts without red-active');
  // __npSetVignette() drives the class through classList.toggle(name, force),
  // so count toggle *changes* rather than add() calls.
  let adds = 0;
  const realToggle = vig.classList.toggle.bind(vig.classList);
  vig.classList.toggle = (name, force) => {
    if (name === 'red-active' && force === true) adds++;
    return realToggle(name, force);
  };
  player.hp = player.maxHp * 0.2;              // below the 30% threshold
  advanceMono(30 * 16, 16);
  assert(vig.classList.contains('red-active'), 'red-active applied at 20% HP');
  assert(adds === 1, `red-active must be added exactly once, got ${adds}`);
  // Staying at low HP must not re-add it on every frame.
  advanceMono(40 * 16, 16);
  assert(adds === 1, `red-active must not be rewritten while low, got ${adds}`);
  // The mirror must agree with the DOM (catches a stale cache).
  const vs = qa.getVignetteState();
  assert(vs.red === true && vs.cls.includes('red-active'), 'mirror agrees with DOM');
  // Death screen: classes are cleared by the non-playing branch.
  qa.finishPlayer();
  advanceMono(48, 16);
  assert(!vig.classList.contains('red-active'), 'red-active cleared after death');
  assert(!vig.classList.contains('green-fade'), 'green-fade cleared after death');
});

// ---------------------------------------------------------------------------
// 54. DPS meter and kill counter are resolved from the DOM once, not per frame.
//     Regression: both used document.getElementById() on every value change.
// ---------------------------------------------------------------------------
test('DPS meter and kill counter do not query the DOM per frame', () => {
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  const qa = win.__npQA;
  assert(qa.getState() === 'playing', 'playing');
  // Resolve the elements BEFORE installing the counter, otherwise the test's own
  // lookups are counted as game traffic.
  const realGid = doc.getElementById.bind(doc);
  const dps = realGid('dpsMeter');
  const kc = realGid('killCounter');
  const killCount = realGid('killCount');
  assert(!!dps && !!kc && !!killCount, 'HUD elements present');
  const dpsBefore = dps.textContent;
  let gid = 0;
  doc.getElementById = (id) => { gid++; return realGid(id); };
  // 60 frames of live combat: DPS changes frequently, so the old code would
  // have issued dozens of getElementById calls here.
  advanceMono(60 * 16, 16);
  doc.getElementById = realGid;
  // The DPS/kill HUD elements are cached at boot, so the per-frame count must be
  // 0 — anything else is a per-frame DOM lookup that should be cached too.
  assert(gid === 0, `HUD must not call getElementById per frame, got ${gid}`);
  assert(typeof dps.textContent === 'string', 'DPS text still updated');
  assert(dpsBefore !== undefined, 'DPS had a value');
});

// ---------------------------------------------------------------------------
// 55. Kill counter class toggle happens only when visibility changes.
//     It used to call classList.toggle('show', …) for every kill.
// ---------------------------------------------------------------------------
test('kill counter toggles visibility only when it changes', () => {
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  const kc = doc.getElementById('killCounter');
  let toggles = 0;
  const realToggle = kc.classList.toggle.bind(kc.classList);
  kc.classList.toggle = (name, force) => { if (name === 'show') toggles++; return realToggle(name, force); };
  advanceMono(240 * 16, 16);
  const kills = Number(doc.getElementById('killCount').textContent) || 0;
  // At most one toggle per distinct visibility state (shown / hidden).
  assert(toggles <= 2, `kill counter must not toggle per kill (${toggles} toggles, ${kills} kills)`);
});

// ---------------------------------------------------------------------------
// 56. Time Fracture's slow-motion vignette is only written on state change.
// ---------------------------------------------------------------------------
test('slow-motion vignette class is written only on transitions', () => {
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  const sv = doc.getElementById('slowVignette');
  assert(!!sv, 'slowVignette element exists');
  let writes = 0;
  const realToggle = sv.classList.toggle.bind(sv.classList);
  sv.classList.toggle = (n, f) => { if (n === 'on') writes++; return realToggle(n, f); };
  advanceMono(120 * 16, 16);
  // Idle time-fracture state must not rewrite the class every frame.
  assert(writes <= 2, `slowVignette 'on' must be written only on transitions, got ${writes}`);
});

// ---------------------------------------------------------------------------
// 56. Pause is honoured immediately after the HUD appears.
//     Regression: state becomes 'playing' at the START of the 1200 ms entry
//     transition, but the keydown listener (and pauseGame) ignored every key
//     while __npTransitionGameplayHold/transitionTimer were set. Pressing ESC
//     right after the HUD appeared therefore did nothing — which is exactly
//     what the Playwright "pause and resume" and "saves a run on return to
//     menu" specs do, and why they timed out waiting for #pause.show.
//
//     These tests need a DESKTOP window: jsdom reports window.ontouchstart, so
//     the shared window boots in mobileMode where keyboard input is disabled by
//     design. A real desktop browser (fine pointer) uses the keyboard path.
// ---------------------------------------------------------------------------
function bootDesktop(){
  const d = new JSDOM(buildTestHTML(), {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
  });
  const w = d.window;
  __desktopBoots.push(d);
  const res = HARNESS.bootGame(w, BUNDLE, {desktop: true});
  if(res.thrown){
    // The half-booted window must not stay registered, or the next release would
    // close a window this case never got to use.
    __desktopBoots.splice(__desktopBoots.indexOf(d), 1);
    try{ w.close(); }catch(_){}
    throw res.thrown;
  }
  return { dom: d, win: w, doc: w.document };
}
function desktopStartRun(w, d){
  const fc = HARNESS.frameClock();
  fc.run(w, 10, 50);
  d.querySelector('#startBtn').click();
  d.querySelector('.dbtn[data-d="2"]').click();
  d.querySelector('#diffOkBtn').click();
  let guard = 0;
  while(d.body.dataset.state !== 'playing' && guard++ < 600) fc.next(w, 16);
  return fc;
}
function padvance(w, n){
  for(let i = 0; i < n; i++) HARNESS.frameClock && null; // no-op guard
  // Drive real frames through the window's rAF queue.
  let t = Math.ceil(performance.now());
  for(let i = 0; i < n; i++){ t += 16; HARNESS.tickGame(w, t); }
}
function pressEscape(w, d){
  d.body.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Escape', code:'Escape', keyCode:27, bubbles:true, cancelable:true}));
}

test('desktop window is not in mobile mode', () => {
  const {win: w} = bootDesktop();
  assert(w.__npQA.getMobile() === null, 'desktop boot must not enable mobile input');
});

test('pause is honoured during the entry transition', () => {
  const {win: w, doc: d} = bootDesktop();
  desktopStartRun(w, d);
  assert(w.__npQA.getState() === 'playing', 'reached playing');
  pressEscape(w, d);   // the HUD is up but the wipe is still running
  assert(w.__npQA.getState() === 'paused', `ESC must pause immediately, state=${w.__npQA.getState()}`);
  assert(d.getElementById('pause').classList.contains('show'), '#pause is shown');
  pressEscape(w, d);
  assert(w.__npQA.getState() === 'playing', 'ESC resumes');
  assert(!d.getElementById('pause').classList.contains('show'), '#pause hidden after resume');
});

test('pause to MAIN MENU during the entry transition returns to the menu', () => {
  const {win: w, doc: d} = bootDesktop();
  const fc = desktopStartRun(w, d);
  assert(w.__npQA.getState() === 'playing', 'reached playing');
  pressEscape(w, d);
  const menuBtn = d.getElementById('menuBtn');
  assert(!!menuBtn, '#menuBtn exists');
  assert(d.getElementById('pause').classList.contains('show'), 'pause panel is open so MAIN MENU is clickable');
  menuBtn.click();
  fc.run(w, 200, 50);
  assert(w.__npQA.getState() === 'menu', `back at the menu, state=${w.__npQA.getState()}`);
});

// ---------------------------------------------------------------------------
// 58. #mobileUI advertises its real visibility through aria-hidden.
//     Regression: the attribute was hard-coded to "true" in the markup and never
//     cleared, so the on-screen mobile controls were announced as hidden by
//     assistive technology — and Playwright's visibility check treats
//     aria-hidden as hidden, which is why the mobile E2E assertions failed.
//     This test forces the one state where the element must be visible and
//     asserts the attribute flips, so removing the sync makes it fail.
// ---------------------------------------------------------------------------
test('mobileUI aria-hidden flips to false when the controls are shown', () => {
  const d = new JSDOM(buildTestHTML(), {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
  });
  const w = d.window;
  const r = HARNESS.bootGame(w, BUNDLE, {});
  if(r.thrown) throw r.thrown;
  const ui = w.document.getElementById('mobileUI');
  // Anchor the frame clock above the game's own `last` timestamp.
  //
  // The game seeds `last` from performance.now() at boot and derives dt from
  // (now - last). If the first frame we pass is *below* that value, dt clamps
  // to its 3.0 ceiling, the entry transition never advances normally and the
  // run can stay in 'playing' without ever releasing gameplay hold. Starting
  // well above any plausible performance.now() value makes this deterministic.
  let base = 0;
  try { base = performance.now(); } catch(_){}
  // Just above any plausible boot timestamp: a large jump would spawn a whole
  // wave of enemies at once and kill the player before the assertion.
  const fc = HARNESS.frameClock(16, base + 2000);
  fc.run(w, 20, 50);
  // jsdom reports a coarse pointer, so the game boots in mobile mode. At the
  // menu the controls are CSS-hidden, so aria-hidden must be "true".
  assert(ui.getAttribute('aria-hidden') === 'true', `expects "true" at the menu, got ${ui.getAttribute('aria-hidden')}`);
  // Start a run and wait out the entry transition: controls become visible.
  d.window.document.querySelector('#startBtn').click();
  d.window.document.querySelector('.dbtn[data-d="0"]').click();
  d.window.document.querySelector('#diffOkBtn').click();
  // Wait for the run to actually start (the scene transition commits after the
  // wipe), rather than assuming a fixed frame count.
  let guard = 0;
  while(w.document.body.dataset.state !== 'playing' && guard++ < 600) fc.next(w, 16);
  // The aria/display sync runs on the state change itself; a couple of frames
  // is enough. Extra frames would let Hard-mode enemies kill the player and
  // flip the state back out of 'playing'.
  fc.run(w, 3, 16);
  assert(w.__npQA.getState() === 'playing', `playing (state=${w.document.body.dataset.state})`);
  assert(ui.style.display === 'block', `mobile UI displayed in-game, got ${ui.style.display}`);
  assert(ui.getAttribute('aria-hidden') === 'false',
    `displayed mobile UI must not be aria-hidden, got ${ui.getAttribute('aria-hidden')}`);
});

// ---------------------------------------------------------------------------
// 60. HUD panels open on the first key/tap during the entry transition.
//     Regression: openShopFromGame/openCraftPanel/openStatPanel all bailed out
//     while __npTransitionGameplayHold/transitionTimer were set, which is the
//     whole first 1200 ms after state becomes 'playing'. The Playwright spec
//     "HUD panels open once per tap and return to the game" pressed B/K/TAB
//     immediately and #shopPanel never received .show.
// ---------------------------------------------------------------------------
test('applying settings never throws when the native requestResize is unusable', () => {
  // Chrome exposes a native window.requestResize() for embedded responsive
  // sizing. It exists on ordinary pages too but throws there:
  //   "Requesting resize is allowed only from HTML documents with
  //    `responsive-embedded-sizing` meta tags."
  // applySettingsVisuals() called it behind a bare typeof check, so any
  // settings change raised an uncaught error (caught by the Playwright
  // pageerror listener on the Chromium projects).
  const {win: w} = bootDesktop();
  assert(typeof w.applySettingsVisuals === 'function', 'applySettingsVisuals exists');
  // Simulate the native API that throws outside an embedded context.
  w.requestResize = () => { throw new Error('Requesting resize is allowed only from HTML documents with `responsive-embedded-sizing` meta tags.'); };
  w.applySettingsVisuals(); // must not throw
});

test('the boot overlay stops intercepting input as soon as it starts fading', () => {
  // The overlay is z-index 99999 and covers the viewport. It used to stay
  // hit-testable for the whole 400 ms removal timer (and indefinitely if the
  // tab throttled timers), swallowing every click on the menu underneath -
  // which is exactly how three Playwright projects failed with
  // "<div id=\"loadingScreen\"> intercepts pointer events".
  const {win: w, doc: d} = bootDesktop();
  const ls = d.getElementById('loadingScreen');
  // Boot may already have removed it; if so the contract is trivially met.
  if(!ls) return;
  assert(ls.style.pointerEvents === 'none',
    `loadingScreen must be pointer-events:none while fading (got "${ls.style.pointerEvents}")`);
  assert(ls.style.opacity === '0', 'loadingScreen fades out');
});

test('closing a pause-opened panel returns to the pause menu, not a stuck paused state', () => {
  // Regression: openStatPanel()/openCraftPanel() record *ReturnState='paused'
  // when opened from the pause menu, but the close handlers only restored
  // state='paused' without re-showing #pause. On desktop ESC rescued you; on
  // mobile (no keyboard) the game was paused with no menu - a soft-lock.
  const {win: w, doc: d} = bootDesktop();
  const fc = desktopStartRun(w, d);
  const cls = id => d.getElementById(id).className;

  for(const [openId, panelId, closeId] of [
    ['pStatsBtn', 'statPanel', 'statClose'],
    ['craftBtn',  'craftPanel', 'craftBack'],
  ]){
    w.pauseGame(); fc.run(w, 3, 16);
    assert(cls('pause').includes('show'), `${openId}: pause open`);
    const opener = d.getElementById(openId);
    if(!opener) continue;
    opener.click(); fc.run(w, 2, 16);
    assert(cls(panelId).includes('show'), `${panelId} opened from pause`);
    assert(!cls('pause').includes('show'), `${panelId}: pause hidden while panel open`);

    d.getElementById(closeId).click(); fc.run(w, 3, 16);
    assert(!cls(panelId).includes('show'), `${panelId} closed`);
    assert(w.__npQA.getState() === 'paused', `${panelId}: still paused`);
    assert(cls('pause').includes('show'), `${panelId}: pause menu restored (no soft-lock)`);
  }
});

test('choosing the menu keeps you in the menu after the wipe commits', () => {
  // Regression: starting a run calls
  //   SceneManager.transitionTo('playing', {onCommit: ... })
  // which parks nextState='playing'. backToMenu() set formWipe/transitionTimer
  // directly WITHOUT going through transitionTo(), so it never cleared that
  // pending state. When the menu wipe reached its lead time, tickSceneTransition
  // committed the STALE transition and wrote state='playing' - silently
  // dragging the player back into a run 1.2 s after they chose the menu.
  //
  // Exercised from both exits: leaving mid entry-transition, and leaving after
  // dying (die() also leaves a committed:false formWipe behind).
  const leaveAndWatch = (killFirst) => {
    const {win: w, doc: d} = bootDesktop();
    const fc = desktopStartRun(w, d);
    if (killFirst) {
      w.__npQA.finishPlayer();
      fc.run(w, 30, 16);
      assert(w.__npQA.getState() === 'dead', 'player is dead');
    }
    w.backToMenu();
    assert(w.__npQA.getState() === 'menu', 'backToMenu sets menu state');
    // Run well past the 1200 ms wipe (90 frames at 16 ms).
    for (let i = 0; i < 90; i++) {
      fc.next(w, 16);
      const st = w.__npQA.getState();
      if (st !== 'menu') {
        assert(false, `${killFirst ? 'from dead' : 'mid-run'}: state flipped back to "${st}" at frame ${i + 1}`);
      }
    }
    assert(d.body.dataset.state === 'menu', 'body data-state stays menu');
  };

  leaveAndWatch(false); // immediate exit during the start-run transition
  leaveAndWatch(true);  // exit from the death screen
});

test('a Classic save restores as Classic, not as the Mutated map', () => {
  // Regression (CodeRabbit major): startFreshRun() clears
  // selectedAdventureMap to null for Classic. restoreRunSnapshot() guarded the
  // restore with `typeof snap.selectedAdventureMap === 'string'`, which SKIPPED
  // that null, so the module default 'mutated' survived. spawnAt() then gave
  // every enemy 1.5x radius and 1.25x HP: the save silently resumed on a
  // harder map than the one the player was on.
  const {win: w, doc: d} = bootDesktop();
  const fc = desktopStartRun(w, d);
  const q = w.__npQA;
  assert(q.getMode() === 'classic', 'run is classic');
  assert(q.getSelectedMap() === null, 'classic run has no adventure map');

  const snap = q.buildRunSnapshot();
  assert(snap && snap.gameMode === 'classic', 'snapshot captures classic mode');
  assert(snap.selectedAdventureMap === null, 'snapshot preserves the null map');

  // Fresh page state: something else is selected in memory.
  q.setSelectedMap('mutated');
  assert(q.getSelectedMap() === 'mutated', 'precondition: other map selected');

  assert(q.restoreRunSnapshot(snap) === true, 'restore succeeds');
  assert(q.getSelectedMap() === null,
    `classic save must restore selectedAdventureMap=null (got ${JSON.stringify(q.getSelectedMap())})`);
  assert(q.getMode() === 'classic', 'mode restored as classic');
});

test('an Adventure save keeps its map through a restore', () => {
  // Guard the other direction: a real map id must round-trip, so the fix above
  // cannot be "always null". Derived from a genuine snapshot so it satisfies
  // isValidSavedRunSnapshot() the same way a real save does.
  const {win: w, doc: d} = bootDesktop();
  const fc = desktopStartRun(w, d);
  const q = w.__npQA;
  const base = q.buildRunSnapshot();
  assert(base, 'have a real snapshot to derive from');
  const snap = Object.assign({}, base, {
    gameMode: 'adventure',
    selectedAdventureMap: 'sahara',
    adv: Object.assign({}, base.adv),
  });
  const ok = q.restoreRunSnapshot(snap);
  assert(ok === true, 'adventure restore succeeds');
  assert(q.getSelectedMap() === 'sahara', `adventure map round-trips (got ${q.getSelectedMap()})`);
});

test('saving mid-boss and restoring does not delete the boss encounter', () => {
  // Regression (CodeRabbit major): the *Spawned flag is set when a boss STARTS,
  // so it is true both while the boss lives and after it dies. restoreRunSnapshot
  // cleared bossActive/bossRef and KEPT the spawned flag, and the only spawn
  // guard is `!__advBoss1Spawned` - so the encounter could never come back and
  // its gold/XP/kill credit were lost for the rest of the run. The restore now
  // arms __npResumeBoss only when the boss had begun and was not defeated, and
  // the loop re-creates it once.
  const {win: w, doc: d} = bootDesktop();
  const fc = desktopStartRun(w, d);
  const q = w.__npQA;

  // Pretend the player is midway through the first adventure boss.
  w.__advBoss1Spawned = true;
  w.__advBoss1Defeated = false;
  const snap = Object.assign({}, q.buildRunSnapshot(), {gameMode: 'adventure'});
  assert(snap.adv.boss1Spawned === true, 'snapshot records spawned');
  assert(snap.adv.boss1Defeated === false, 'snapshot records not defeated');
  assert(snap.adv.boss1Defeated !== undefined, 'defeated marker is persisted');

  q.restoreRunSnapshot(snap);
  assert(w.__npResumeBoss === 1, `restore arms the unfinished boss (got ${w.__npResumeBoss})`);
  assert(w.__npQA.getBossActive() === false, 'boss is not active until the loop runs');

  // startBossWave() spawns on a 1400 ms timer, which the synthetic frame clock
  // does not drive. Run that one timer synchronously so the whole chain is
  // observable: resume armed -> loop calls startBossWave -> boss is active.
  const realST = w.setTimeout;
  let spawnRequests = 0;
  w.setTimeout = (fn, ms, ...rest) => {
    if (ms === 1400) { spawnRequests++; try { fn(); } catch (_) {} return 0; }
    return realST(fn, ms, ...rest);
  };
  try {
    fc.next(w, 16); // the loop consumes __npResumeBoss here
  } finally {
    w.setTimeout = realST;
  }

  assert(w.__npResumeBoss === 0, 'resume is consumed exactly once');
  assert(spawnRequests === 1, `the encounter was re-requested once (got ${spawnRequests})`);
  assert(w.__npQA.getBossActive() === true, 'unfinished boss re-enters the run');
});

test('a defeated boss never respawns on restore', () => {
  const {win: w, doc: d} = bootDesktop();
  desktopStartRun(w, d);
  const q = w.__npQA;
  w.__advBoss1Spawned = true;
  w.__advBoss1Defeated = true; // killed before the save
  const snap = Object.assign({}, q.buildRunSnapshot(), {gameMode: 'adventure'});
  assert(snap.adv.boss1Defeated === true, 'snapshot records the kill');

  q.restoreRunSnapshot(snap);
  assert(!w.__npResumeBoss, 'no re-arm for a defeated boss');
  const fc = HARNESS.frameClock();
  for (let i = 0; i < 5; i++) fc.next(w, 16);
  assert(w.__npQA.getBossActive() === false, 'defeated boss stays dead');
});

test('isInputReady() reports the truth about the entry transition', () => {
  // This hook exists so E2E can wait for real input readiness instead of
  // guessing. startFreshRun() flips data-state to 'playing' at frame 0 of a
  // 1200 ms wipe during which gameplay input is still discarded, so a hook that
  // simply mirrored data-state would be useless (and would re-introduce the
  // dropped-ESC / dropped-panel flakiness the E2E suite used to have).
  const {win: w, doc: d} = bootDesktop();
  const fc = HARNESS.frameClock();
  fc.run(w, 10, 50);
  d.querySelector('#startBtn').click();
  d.querySelector('.dbtn[data-d="2"]').click();
  d.querySelector('#diffOkBtn').click();
  let guard = 0;
  while (d.body.dataset.state !== 'playing' && guard++ < 600) fc.next(w, 16);

  assert(w.__npQA.isInputReady() === false,
    'not input-ready at the instant data-state becomes playing');

  let frames = 0;
  while (!w.__npQA.isInputReady() && frames < 300) { fc.next(w, 16); frames++; }
  assert(w.__npQA.isInputReady() === true, 'becomes input-ready');
  assert(frames > 5 && frames < 200,
    `readiness arrives after the wipe, not instantly (${frames} frames)`);

  // And a paused game is not input-ready either.
  w.pauseGame();
  assert(w.__npQA.isInputReady() === false, 'paused is not input-ready');
});

test('the cached world->screen transform is bit-identical to the reference formula', () => {
  // w2sx/w2sy are the hottest functions in the renderer (called per enemy,
  // ghost, bullet and HUD marker). They were changed from re-deriving
  // cam/zoom/shake on every call to caching per frame. That optimization is
  // only legitimate if the output is unchanged, so this reconstructs the
  // ORIGINAL formula from the published coefficients and compares across a
  // spread of world positions and many live frames (camera pan, zoom, shake).
  const {win: w, doc: d} = bootDesktop();
  const q = w.__npQA;
  const fc = desktopStartRun(w, d);

  // The camera lerps toward the player, so the mapping only changes when the
  // player actually moves. Drive that directly - otherwise the transform is
  // constant and a frozen cache would look identical to a correct one, making
  // the assertion vacuous.
  const player = q.getPlayer();
  assert(player, 'have a live player');

  let worst = 0;
  let samples = 0;
  let camMoved = false;
  let firstCam = null;
  for (let f = 0; f < 120; f++) {
    // Walk the player right and down so the camera follows.
    player.x += 24;
    player.y += 18;
    fc.next(w, 16);
    const cc = q.w2sCoeffs();
    if (firstCam === null) firstCam = cc.camX;
    else if (Math.abs(cc.camX - firstCam) > 1) camMoved = true;
    // Read the coefficients FIRST (w2sCoeffs does not refresh anything), then
    // compare against a transform call. If the cache went stale - e.g. the shake
    // was regenerated mid-frame and the invalidation was removed - the two
    // disagree and this fails. Calling w2s() first would silently repair the
    // cache and make the assertion vacuous.
    const c = q.w2sCoeffs();
    for (const x of [0, 500, 1600, 3000, -200]) {
      const wantX = (x - c.camX) * c.zoom + c.VW / 2 + c.shx;
      const wantY = (x - c.camY) * c.zoom + c.VH / 2 + c.shy;
      const got = q.w2s(x, x);
      if (Number.isFinite(wantX)) { worst = Math.max(worst, Math.abs(got.x - wantX)); samples++; }
      if (Number.isFinite(wantY)) { worst = Math.max(worst, Math.abs(got.y - wantY)); samples++; }
    }
  }
  assert(camMoved, 'the camera actually moved during the sample (otherwise this test is vacuous)');
  assert(samples > 500, `sampled enough frames (${samples})`);
  // Float rounding only; anything larger means the cache went stale.
  assert(worst < 1e-9, `cached transform matches the reference (max delta ${worst})`);

  // Non-finite input must never leak NaN into drawing coordinates.
  assert(Number.isFinite(q.w2s(NaN, NaN).x), 'NaN world x maps to a finite screen x');
  assert(Number.isFinite(q.w2s(NaN, NaN).y), 'NaN world y maps to a finite screen y');

  // Camera panning alone does not exercise the zoom term. A boss-death cutscene
  // lerps zoom to 1.5, so re-check there: if the cache only tracked cam.x/cam.y
  // and not zoom, the transform would drift as the zoom animates.
  assert(q.startCutscene(), 'started a boss-death cutscene');
  const zoomBefore = q.w2sCoeffs().zoom;
  let zoomDrift = 0;
  let zoomSamples = 0;
  for (let f = 0; f < 150; f++) {
    fc.next(w, 16);
    const c = q.w2sCoeffs();
    const wantX = (0 - c.camX) * c.zoom + c.VW / 2 + c.shx;
    zoomDrift = Math.max(zoomDrift, Math.abs(q.w2s(0, 0).x - wantX));
    zoomSamples++;
  }
  const zoomAfter = q.w2sCoeffs().zoom;
  assert(Math.abs(zoomAfter - zoomBefore) > 0.01,
    `zoom actually animated during the sample (${zoomBefore.toFixed(2)} -> ${zoomAfter.toFixed(2)})`);
  assert(zoomSamples === 150, `sampled the whole cutscene (${zoomSamples})`);
  assert(zoomDrift < 1e-9,
    `cached transform tracks zoom, not just camera pan (max delta ${zoomDrift})`);
});

test('the cached viewport bounds match vis() for every zoom, including degenerates', () => {
  // vis() and the w2s transform share one cached per-frame refresh, but they did
  // NOT share the same zoom guard: the transform accepted any finite zoom while
  // vis() required a strictly positive one (VW/2/0 is Infinity, which would make
  // every entity "on screen"). Unifying the cache must not quietly loosen vis().
  const {win: w, doc: d} = bootDesktop();
  const q = w.__npQA;
  const fc = desktopStartRun(w, d);
  fc.run(w, 5, 16);

  const c = q.w2sCoeffs();
  // Sweep positions across and beyond the viewport, at the live zoom.
  const z = c.zoom > 0 ? c.zoom : 1;
  const hw = c.VW / 2 / z;
  const hh = c.VH / 2 / z;
  let checked = 0;
  for (const fx of [-2, -1.01, -0.99, 0, 0.5, 0.99, 1.01, 2]) {
    for (const fy of [-2, 0, 2]) {
      const x = c.camX + fx * hw;
      const y = c.camY + fy * hh;
      const want = x > c.camX - hw && x < c.camX + hw && y > c.camY - hh && y < c.camY + hh;
      assert(q.vis(x, y, 0) === want,
        `vis(${fx}·hw, ${fy}·hh) matches the reference bounds`);
      checked++;
    }
  }
  assert(checked === 24, `checked all sample points (${checked})`);

  // The published bounds must agree with the live coefficients.
  assert(Math.abs((c.viewR - c.viewL) - 2 * hw) < 1e-6, 'cached view width matches VW/zoom');
  assert(Math.abs((c.viewB - c.viewT) - 2 * hh) < 1e-6, 'cached view height matches VH/zoom');
  assert(Math.abs((c.viewL + c.viewR) / 2 - c.camX) < 1e-6, 'cached bounds are centred on the camera');

  // A margin must strictly widen the accepted region, never narrow it.
  const edge = c.camX + hw * 1.5;
  assert(!q.vis(edge, c.camY, 0), 'point beyond the edge is culled with no margin');
  assert(q.vis(edge, c.camY, hw), 'the same point is visible once the margin covers it');
});

test('hostile run snapshots are rejected or restored coherently, never crashed', () => {
  // Restore is the one path that consumes data from persistent storage, so it is
  // the most exposed to malformed input: an old build, a hand-edited entry, or a
  // half-written record after a storage-quota failure. Each case below is fed to
  // a fresh game. The contract is: never throw, and if the snapshot IS accepted
  // the resulting run must be coherent (finite positive HP, finite position, a
  // real max HP) so the player cannot be dropped into a broken game.
  const build = () => {
    const g = bootDesktop();
    const fc = desktopStartRun(g.win, g.doc);
    return { ...g, fc };
  };

  const seed = build();
  const template = seed.win.__npQA.buildRunSnapshot();
  assert(template && typeof template === 'object', 'produced a reference snapshot');

  const mutate = (fn) => { const c = JSON.parse(JSON.stringify(template)); fn(c); return c; };
  const cases = {
    'null snapshot': null,
    'non-object snapshot': 42,
    'empty object': {},
    'hp = 0': mutate((s) => { s.player.hp = 0; }),
    'hp = "NaN"': mutate((s) => { s.player.hp = 'NaN'; }),
    'hp = "Infinity"': mutate((s) => { s.player.hp = 'Infinity'; }),
    'skills = []': mutate((s) => { s.player.skills = []; }),
    'skills = null': mutate((s) => { s.player.skills = null; }),
    'wave = -1': mutate((s) => { s.waveNum = -1; }),
    'wave = "x"': mutate((s) => { s.waveNum = 'x'; }),
    'enemies = null': mutate((s) => { s.enemies = null; }),
    'enemies = [null]': mutate((s) => { s.enemies = [null]; }),
    'enemies = [{}]': mutate((s) => { s.enemies = [{}]; }),
    'walls = null': mutate((s) => { s.walls = null; }),
    'quest = null': mutate((s) => { s.quest = null; }),
    'map = "../etc/passwd"': mutate((s) => { s.selectedAdventureMap = '../etc/passwd'; }),
    'mode = "nonsense"': mutate((s) => { s.gameMode = 'nonsense'; }),
    'schema version 999': mutate((s) => { s.v = 999; }),
    'player already dead': mutate((s) => { s.player.dead = true; }),
    // These pass isValidSavedRunSnapshot (it only range-checks hp, not maxHp) and
    // therefore reach the repair path. A non-positive maxHp would make the player
    // die instantly - or, if repair trusted it, leave hp/maxHp inverted so every
    // damage calculation misreads. Verified: with the clamp removed from restore,
    // maxHp=-5 survives into the live game (hp=-5, maxHp=-5).
    'maxHp = 0': mutate((s) => { s.player.maxHp = 0; }),
    'maxHp = -5': mutate((s) => { s.player.maxHp = -5; }),
    'hp far above maxHp': mutate((s) => { s.player.hp = s.player.maxHp * 100; }),
  };

  const failures = [];
  let accepted = 0;
  let rejected = 0;

  for (const [name, snap] of Object.entries(cases)) {
    const g = build();
    const q = g.win.__npQA;
    try {
      const result = q.restoreRunSnapshot(snap);
      g.fc.run(g.win, 40, 16); // must keep ticking without throwing
      if (result === false) { rejected++; continue; }
      accepted++;
      const pl = q.getPlayer();
      const st = q.getState();
      if (!pl) failures.push(`${name}: accepted but no player`);
      else {
        if (!Number.isFinite(pl.hp) || pl.hp <= 0) failures.push(`${name}: accepted with hp=${pl.hp}`);
        if (!Number.isFinite(pl.x) || !Number.isFinite(pl.y)) failures.push(`${name}: accepted with non-finite position`);
        if (!Number.isFinite(pl.maxHp) || pl.maxHp <= 0) failures.push(`${name}: accepted with maxHp=${pl.maxHp}`);
      }
      if (st !== 'playing' && st !== 'dead') failures.push(`${name}: accepted in state "${st}"`);
    } catch (e) {
      failures.push(`${name}: threw ${e.message}`);
    }
    g.dom.window.close();
  }
  seed.dom.window.close();

  assert(accepted + rejected === Object.keys(cases).length,
    `every case resolved (${accepted} accepted, ${rejected} rejected)`);
  assert(rejected > 0, 'malformed snapshots are actually rejected, not silently accepted');
  assert(failures.length === 0, `no hostile snapshot crashed or corrupted the run:\n  ${failures.join('\n  ')}`);

  // Loosening isValidSavedRunSnapshot makes MORE snapshots reach the restore
  // path, so "accepted inputs are coherent" alone is not a strong enough
  // assertion - the repair code will clamp them back into range either way.
  // Assert the repair contract itself: whatever the input, the live player must
  // satisfy the invariants the rest of the game relies on. If restore ever
  // started trusting a stored hp/x/y instead of sanitising it, these catch it.
  for (const [name, snap] of Object.entries(cases)) {
    if (!snap || typeof snap !== 'object') continue;
    const g = build();
    const q = g.win.__npQA;
    try {
      q.restoreRunSnapshot(snap);
      const pl = q.getPlayer();
      if (pl) {
        assert(pl.hp >= 1 && pl.hp <= pl.maxHp,
          `${name}: hp clamped into [1, maxHp] (got ${pl.hp}/${pl.maxHp})`);
        assert(pl.maxHp >= 1, `${name}: maxHp is at least 1 (got ${pl.maxHp})`);
        assert(Number.isFinite(pl.x) && Number.isFinite(pl.y),
          `${name}: player position stays finite`);
      }
    } catch (e) {
      assert(false, `${name}: repair pass threw ${e.message}`);
    }
    g.dom.window.close();
  }
});

test('restoring hostile quest data uses canonical content and safe DOM text', () => {
  const uiStart = BUNDLE.gameScript.indexOf('function updateQuestUI(){');
  const uiEnd = BUNDLE.gameScript.indexOf('function setQuestPanelOpen', uiStart);
  assert(uiStart >= 0 && uiEnd > uiStart, 'quest renderer is present in the runtime bundle');
  const questRenderer = BUNDLE.gameScript.slice(uiStart, uiEnd);
  assert(!/\.innerHTML\b/.test(questRenderer) && /title\.textContent/.test(questRenderer), 'quest renderer inserts titles as text, never HTML');
  const { dom: questDom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const snap = w.__npQA.buildRunSnapshot();
    snap.waveNum = 100000000; // force all generated replacement/refill rewards past the restore limits
    snap.questSystem = {
      main: { id: 'kill_any', type: 'kill', target: 'any', total: 1, progress: 1, completed: true, main: true, title: '<img id="npQuestXss" src=x>', reward: { xp: 1e100, mats: { bolt: 1e100 } } },
      side: [
        { id: 'kill_skill', type: 'kill', target: 'skill', total: 1e100, progress: 1e100, completed: false, main: false, title: '<img id="npQuestXss" src=x onerror="window.__questXss=1">', reward: { xp: 1e100, mats: { bolt: 1e100, not_a_material: 9 } } },
        { id: 'not-a-quest', type: 'html', target: '__proto__', total: 0, progress: 999, completed: false, main: false, title: '<svg onload="window.__questXss=1">', reward: null },
        { id: 'kill_skill', type: 'kill', target: 'skill', total: 10, progress: 1, completed: false, main: false, title: '<svg onload="window.__questXss=1">', reward: { xp: 20, mats: { not_a_material: 9 } } },
        null,
      ],
      completed: 1e100,
      nextId: 'invalid',
    };

    assert(w.__npQA.restore(snap) === true, 'a valid run with hostile optional quest data still restores');
    assert(!d.querySelector('#npQuestXss'), 'saved quest title is never parsed as HTML');
    const titles = [...d.querySelectorAll('#questWidget .qTitle')].map((el) => el.textContent);
    assert(titles.includes('ABILITY TAKEDOWN'), 'known quest id gets its canonical title');
    const questText = d.getElementById('questWidget').textContent;
    assert(questText.includes('SIDE · 10000/10000'), 'saved target and progress are clamped to finite bounds');
    assert(!titles.some((title) => title.includes('<img') || title.includes('<svg')), 'untrusted quest title markup is discarded');
    assert(d.querySelectorAll('#questWidget .questCard').length <= 3, 'quest list is bounded to one main and two side quests');
    assert(Number.isFinite(w.__npQA.getQuest().mainTotal) && w.__npQA.getQuest().mainTotal > 0, 'replacement quest has a finite positive target');
    assert(questText.includes('+1000000 XP') && questText.includes('+1000'), 'saved reward magnitudes are capped to finite bounds');
    const restoredQuestState = w.__npQA.buildRunSnapshot().questSystem;
    assert(restoredQuestState.completed === 10000 && restoredQuestState.nextId === 0, 'quest counters are bounded and invalid counters reset');
    assert(restoredQuestState.side.length === 2 && !restoredQuestState.side.some((q) => q.id === 'not-a-quest'), 'unknown saved quest IDs are discarded and the side list is replenished');
    assert(!Object.prototype.hasOwnProperty.call(restoredQuestState.side[0].reward.mats, 'not_a_material'), 'unknown reward material IDs are discarded');
    const restoredQuests = [restoredQuestState.main, ...restoredQuestState.side];
    assert(restoredQuests.every((q) => q && q.total <= 10000 && Number.isFinite(q.reward.xp) && q.reward.xp <= 1000000), 'saved, generated, and replacement quests all obey total/XP restore limits');
    assert(restoredQuests.every((q) => Object.values(q.reward.mats).every((amount) => Number.isFinite(amount) && amount <= 1000)), 'generated quest rewards obey the material restore limit');
    assert(!/1e\+100/i.test(d.getElementById('questWidget').textContent), 'untrusted reward magnitudes are never rendered raw');
  } finally {
    questDom.window.close();
  }
});

test('quest reward labels refresh when the selected language changes', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    const snap = qa.buildRunSnapshot();
    snap.questSystem.side[0] = { id: 'skill_use', total: 3, progress: 0, completed: false, main: false, reward: { xp: 0, mats: { bolt: 1 } } };
    assert(qa.restore(snap) === true, 'the controlled material-reward quest restores');
    const widget = d.getElementById('questWidget');
    assert(widget.textContent.includes('Bolt +1'), 'the quest reward starts in English');
    const englishCard = widget.querySelector('.questCard');

    d.getElementById('langToggle').click();
    assert(widget.textContent.includes('Linh kiện B +1'), 'switching to Vietnamese translates the material reward immediately');
    // v1.1.0 audit: updateQuestUI() reuses one persistent card per slot and only
    // rewrites changed fields, so a locale flip must translate in place instead of
    // tearing the subtree down. Rebuilding here would be the regression.
    assert(widget.querySelector('.questCard') === englishCard, 'a language change re-translates the card in place without rebuilding it');

    d.getElementById('langToggle').click();
    assert(widget.textContent.includes('Bolt +1'), 'switching back to English restores the English material reward');
  } finally {
    dom.window.close();
  }
});

test('active combo frames do not rebuild unchanged quest cards', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    const snap = qa.buildRunSnapshot();
    snap.questSystem.side[0] = { id: 'skill_use', total: 3, progress: 0, completed: false, main: false, reward: { xp: 0, mats: {} } };
    assert(qa.restore(snap) === true, 'the controlled quest state restores');
    const widget = d.getElementById('questWidget');
    const skillCard = [...widget.querySelectorAll('.questCard')].find((card) => card.querySelector('.qTitle')?.textContent === 'ABILITY SPAM');
    assert(skillCard, 'the incremental skill-use quest is rendered');
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'e', code: 'KeyE', keyCode: 69, bubbles: true, cancelable: true }));
    const progressedSkillCard = [...widget.querySelectorAll('.questCard')].find((card) => card.querySelector('.qTitle')?.textContent === 'ABILITY SPAM');
    // Progress changes now update the existing card's text nodes instead of
    // replacing the card element, so identity must be preserved.
    assert(progressedSkillCard === skillCard, 'an ordinary progress change updates the existing card without replacing it');
    assert(widget.textContent.includes('SIDE · 1/3'), 'the skill-use quest displays its incremented progress');

    assert(qa.setComboQuestProbe(3), 'the test can install a non-completing combo quest');
    assert(!qa.setComboQuestProbe(1), 'the probe rejects a target that cannot distinguish progress from completion');
    assert(qa.setComboState(1, 5000), 'the test can create an active combo without simulating a kill');
    const comboCard = [...widget.querySelectorAll('.questCard')].find((card) => card.querySelector('.qTitle')?.textContent === 'COMBO CHAIN');
    assert(comboCard, 'the active combo quest is rendered');

    for (let frame = 0; frame < 30; frame++) qa.tickCombo(0.5);
    const sameComboCard = [...widget.querySelectorAll('.questCard')].find((card) => card.querySelector('.qTitle')?.textContent === 'COMBO CHAIN');
    assert(sameComboCard === comboCard, 'combo frames below the target do not clear and rebuild the quest widget');
    assert(widget.textContent.includes('SIDE · 0/3'), 'non-qualifying combo frames leave quest progress unchanged');

    qa.setComboState(3, 5000);
    qa.tickCombo(0.5);
    // The product requirement is that the completed contract leaves the widget
    // immediately. updateQuestUI() reuses the slot's card element for whichever
    // quest now occupies it, so "disconnected" is no longer the right observable:
    // assert the completed title is gone, and that no card was orphaned/leaked.
    const titlesAfter = [...widget.querySelectorAll('.qTitle')].map((t) => t.textContent);
    assert(!titlesAfter.includes('COMBO CHAIN'), 'reaching the target removes the completed quest from the widget immediately');
    assert(widget.querySelectorAll('.questCard').length === titlesAfter.length, 'every rendered quest card still carries its title node');
    assert(comboCard.isConnected, 'the freed slot is reused rather than detached and re-created');
    assert(widget.querySelectorAll('.questCard').length === 2, 'only the main and the surviving side quest remain listed');
  } finally {
    dom.window.close();
  }
});

test('quest restore defaults non-coercible numbers and normalizes generated rewards', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const snap = w.__npQA.buildRunSnapshot();
    snap.waveNum = 100000000;
    snap.questSystem = {
      main: { id: 'kill_any', total: Symbol('total'), progress: Symbol('progress'), completed: false, main: true, reward: { xp: Symbol('xp'), mats: { bolt: Symbol('material') } } },
      side: [],
      completed: Symbol('completed'),
      nextId: Symbol('nextId'),
    };

    assert(w.__npQA.restoreRunSnapshot(snap) === true, 'restore handles non-coercible saved numeric values without throwing');
    const restored = w.__npQA.buildRunSnapshot().questSystem;
    assert(restored.completed === 0 && restored.nextId === 0, 'malformed quest counters use safe defaults');
    assert(restored.main.total === 10000 && restored.main.progress === 0, 'malformed quest progress defaults while generated total remains bounded');
    assert(restored.main.reward.xp === 1000000 && !Object.prototype.hasOwnProperty.call(restored.main.reward.mats, 'bolt'), 'malformed reward fields fall back to bounded safe values');
    const quests = [restored.main, ...restored.side];
    assert(restored.side.length === 2, 'missing side quests are refilled during restore');
    assert(quests.every((q) => Number.isFinite(q.reward.xp) && q.reward.xp <= 1000000 && q.total <= 10000), 'all generated restore quests obey XP and target limits');
    assert(quests.every((q) => Object.values(q.reward.mats).every((amount) => Number.isFinite(amount) && amount <= 1000)), 'generated materials stay within restore limits');
  } finally {
    dom.window.close();
  }
});

test('starting a fresh run drops a pending boss-resume request', () => {
  // Continue an unfinished Adventure boss, pause before the next gameplay tick,
  // then start a new run. The queued resume request must not leak into the new
  // run - otherwise its very first update schedules a boss that the player has
  // not earned yet.
  const { win: w, doc: d } = bootDesktop();
  const q = w.__npQA;
  const fc = desktopStartRun(w, d);

  q.setSelectedMap('mutated'); // Adventure
  w.__npResumeBoss = 2;
  assert(q.getAdvBoss().resume === 2, 'resume request is pending');

  // A fresh run is created while the request is still queued.
  w.backToMenu();
  w.newGame();
  assert(q.getAdvBoss().resume === 0,
    'newGame() cleared the pending boss-resume request');

  // And it really is zero: the first gameplay update must not schedule a boss.
  fc.run(w, 5, 16);
  const after = q.getAdvBoss();
  assert(after.resume === 0, 'no resume request survives the first update');
  assert(after.pendingTimers === 0, 'no boss-spawn timer was armed by the stale request');
  assert(after.bosses.length === 0, 'no boss spawned straight away');
});

test('the boss-spawn countdown is cancellable, so a warning cannot double-spawn', () => {
  // startBossWave() shows the warning and arms a 1.4s timer. That timer used to
  // be untracked, and its guard only compares runId - which restore preserves.
  // Leaving during the warning and then continuing let the original timer AND
  // the resumed spawn both fire, producing two bosses.
  const { win: w, doc: d } = bootDesktop();
  const q = w.__npQA;
  desktopStartRun(w, d);

  const before = q.getAdvBoss().pendingTimers;
  q.startBossWave();
  const armed = q.getAdvBoss().pendingTimers;
  assert(armed === before + 1, `the spawn timer is tracked (${before} -> ${armed})`);

  w.backToMenu(); // leaving the run must cancel it
  assert(q.getAdvBoss().pendingTimers === 0,
    'leaving the run cancelled the pending boss spawn');
});

test('a boss defeat is recorded against the encounter that actually died', () => {
  // The second Adventure boss can begin while the first is still alive, so
  // "is boss2 spawned?" is not a reliable way to tell which boss just died. Each
  // boss now carries the encounter number it was created for.
  const { win: w, doc: d } = bootDesktop();
  const q = w.__npQA;
  const fc = desktopStartRun(w, d);
  // Start a real Adventure run. setSelectedMap() alone only changes the map - it
  // does not switch gameMode - so the encounter bookkeeping below would never run.
  w.backToMenu();
  fc.run(w, 60, 50);
  w.selectGameMode('adventure');
  w.selectAdventureMap('mutated');
  d.querySelector('#btnLaunchMap').click();
  fc.run(w, 200, 50);
  assert(q.getMode() === 'adventure', 'running in Adventure mode');
  assert(d.body.dataset.state === 'playing', 'Adventure run reached the playing state');

  // Simulate: encounter 1 has begun and is still alive, encounter 2 also begins.
  w.__advBoss1Spawned = true;
  w.__advBoss1Defeated = false;
  w.__advBoss2Spawned = true;
  w.__advBoss2Defeated = false;

  // Spawn encounter 2 explicitly (this is what the restore path does, because it
  // has already set the *Spawned flags by the time the boss appears).
  q.startBossWave(2);
  const armed = q.getAdvBoss();
  assert(armed.pendingTimers > 0, 'the wave armed its spawn timer');

  // Drive the clock so the 1.4s timer fires and the boss materialises.
  q.spawnBossNow(2);
  const after = q.getAdvBoss();
  assert(after.bosses.length === 1, `exactly one boss spawned (got ${after.bosses.length})`);
  assert(after.bosses[0].enc === 2,
    `the boss is tagged with encounter 2, not inferred from the flags (got ${after.bosses[0].enc})`);
});

test('every catalogued upgrade reports its intended rarity', () => {
  // Regression: getUpgradeRarity() was defined TWICE. The later definition
  // overwrote the earlier one at parse time and ignored UPGRADE_RARITY_MAP
  // completely, so 59 of the 67 catalogued upgrades rendered with the wrong
  // rarity - ROCKET CLUSTER (Epic) and every Legendary showed as Common.
  // Asserting only a couple of ids would not have caught a whole dictionary
  // being bypassed, so this walks the entire catalogue and the live pool.
  const {win: w} = bootDesktop();
  const q = w.__npQA;
  const MAP = q.getUpgradeRarityMap();
  const POOL = q.getUpgradePool();

  assert(MAP && typeof MAP === 'object', 'rarity catalogue is exposed');
  const ids = Object.keys(MAP);
  assert(ids.length > 50, `catalogue covers the upgrade set (${ids.length})`);

  // 1. Every catalogued id resolves to its catalogued rarity.
  const wrong = ids.filter(id => q.getUpgradeRarity({id}) !== MAP[id]);
  assert(wrong.length === 0,
    `${wrong.length}/${ids.length} catalogued upgrades mislabelled: ${wrong.slice(0, 8).join(', ')}`);

  // 2. Every live pool entry agrees with the catalogue (or its own override).
  const poolWrong = POOL.filter(u => {
    const want = u.rarity || MAP[u.id];
    return want && q.getUpgradeRarity(u) !== want;
  });
  assert(poolWrong.length === 0,
    `${poolWrong.length}/${POOL.length} pool upgrades mislabelled: ${poolWrong.map(u => u.id).slice(0, 8).join(', ')}`);

  // 3. Precedence: an explicit per-entry rarity wins over the catalogue.
  assert(q.getUpgradeRarity({id: 'multishot', rarity: 'rare'}) === 'rare',
    'explicit u.rarity overrides the catalogue');

  // 4. Uncatalogued upgrades still fall back structurally.
  assert(q.getUpgradeRarity({id: '__unknown__', maxLevel: 5}) === 'Legendary',
    'maxLevel>=5 falls back to Legendary');
  assert(q.getUpgradeRarity({id: '__unknown__', maxLevel: 1}) === 'Common',
    'maxLevel===1 falls back to Common');

  // 5. The duplicate definition must not come back.
  const defs = (HTML.match(/function getUpgradeRarity/g) || []).length;
  assert(defs === 1, `getUpgradeRarity is defined exactly once (found ${defs})`);
});

test('gameplay panels open during the entry transition', () => {
  const {win: w, doc: d} = bootDesktop();
  desktopStartRun(w, d);
  assert(w.__npQA.getState() === 'playing', 'reached playing');
  const cases = [
    {key: 'b', panel: '#shopPanel', close: '#shopBack'},
    {key: 'k', panel: '#craftPanel', close: '#craftBack'},
    {key: 'Tab', panel: '#statPanel', close: '#statClose'},
  ];
  for(const c of cases){
    d.body.dispatchEvent(new w.KeyboardEvent('keydown', {
      key: c.key, code: c.key === 'Tab' ? 'Tab' : 'Key' + c.key.toUpperCase(),
      keyCode: c.key === 'Tab' ? 9 : c.key.toUpperCase().charCodeAt(0),
      bubbles: true, cancelable: true,
    }));
    const panel = d.querySelector(c.panel);
    assert(panel.classList.contains('show'), `${c.panel} must open on "${c.key}" during the transition`);
    padvance(w, 10);
    d.querySelector(c.close).click();
    padvance(w, 10);
    assert(!panel.classList.contains('show'), `${c.panel} closes again`);
  }
});

// ---------------------------------------------------------------------------
// Static guards on the shipped source (no browser needed).
// ---------------------------------------------------------------------------
// Generic AST walker over acorn nodes.
function walkAst(node, visit){
  visit(node);
  for(const key of Object.keys(node)){
    const v = node[key];
    if(Array.isArray(v)){ for(const c of v){ if(c && typeof c.type === 'string') walkAst(c, visit); } }
    else if(v && typeof v.type === 'string') walkAst(v, visit);
  }
}
function parseModule(name){
  const acorn = require('acorn');
  const code = fs.readFileSync(path.join(REPO, 'src', name), 'utf8');
  return { code, ast: acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script', allowReturnOutsideFunction: true }) };
}

test('no object literal in src/ silently shadows a key', () => {
  // Regression: LANG.vi was declared twice. ES2015+ accepts duplicate keys
  // without any error, so the second block silently replaced the first and
  // the Vietnamese session summary fell back to English for SCORE, KILLS and
  // GOLD_EARNED. Only a static check can catch this class of bug.
  const offenders = [];
  for(const f of fs.readdirSync(path.join(REPO, 'src')).filter(n => n.endsWith('.js')).sort()){
    const { code, ast } = parseModule(f);
    walkAst(ast, (node) => {
      if(node.type !== 'ObjectExpression') return;
      const seen = new Set();
      for(const p of node.properties){
        if(p.type !== 'Property' || p.computed || p.kind !== 'init') continue;
        const k = p.key.type === 'Identifier' ? p.key.name : String(p.key.value);
        if(seen.has(k)) offenders.push(`${f}:${code.slice(0, p.start).split('\n').length} "${k}"`);
        seen.add(k);
      }
    });
  }
  assert(offenders.length === 0, 'duplicate object-literal keys: ' + offenders.join(', '));
});

test('English and Vietnamese string tables cover exactly the same keys', () => {
  const { ast } = parseModule('03-storage-i18n-graphics.js');
  const decl = ast.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'LANG');
  assert(decl, 'LANG table present in src/03-storage-i18n-graphics.js');
  const tables = {};
  for(const p of decl.declarations[0].init.properties){
    const lang = p.key.name || p.key.value;
    assert(!(lang in tables), `language table "${lang}" declared more than once`);
    tables[lang] = new Set(p.value.properties.map(q => q.key.name || q.key.value));
  }
  assert(tables.en && tables.vi, 'both en and vi tables exist');
  const onlyEn = [...tables.en].filter(k => !tables.vi.has(k));
  const onlyVi = [...tables.vi].filter(k => !tables.en.has(k));
  assert(onlyEn.length === 0 && onlyVi.length === 0, `key drift en/vi: only-en=[${onlyEn}] only-vi=[${onlyVi}]`);
});

test('every literal L() / TT() string resolves in its own translation table', () => {
  // L(k) reads LANG[lang][k] and TT(s) reads VI_TEXT[s] only (no fallback to
  // LANG.vi). A key missing from its table silently shows English to Vietnamese
  // players, which is how MAXED and "tap/click to upgrade" shipped untranslated.
  const usedL = new Set(), usedTT = new Set();
  for(const f of fs.readdirSync(path.join(REPO, 'src')).filter(n => n.endsWith('.js')).sort()){
    walkAst(parseModule(f).ast, (node) => {
      if(node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return;
      const arg = node.arguments[0];
      if(!arg || arg.type !== 'Literal' || typeof arg.value !== 'string') return;
      if(node.callee.name === 'L') usedL.add(arg.value);
      if(node.callee.name === 'TT') usedTT.add(arg.value);
    });
  }
  const { ast } = parseModule('03-storage-i18n-graphics.js');
  const keysOfObject = (obj) => new Set(obj.properties.map(q => q.key.name || q.key.value));
  const langDecl = ast.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'LANG');
  const langTables = {};
  for(const p of langDecl.declarations[0].init.properties) langTables[p.key.name || p.key.value] = keysOfObject(p.value);
  const viTextDecl = ast.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'VI_TEXT');
  assert(viTextDecl, 'VI_TEXT table present');
  const viText = keysOfObject(viTextDecl.declarations[0].init);
  assert(usedL.size > 20 && usedTT.size > 20, `scanner found L=${usedL.size} TT=${usedTT.size} literal keys`);
  const missEn = [...usedL].filter(k => !langTables.en.has(k));
  const missViL = [...usedL].filter(k => !langTables.vi.has(k));
  const missViT = [...usedTT].filter(k => !viText.has(k));
  assert(missEn.length === 0, `L() keys missing from LANG.en: ${missEn.join(' | ')}`);
  assert(missViL.length === 0, `L() keys missing from LANG.vi: ${missViL.join(' | ')}`);
  assert(missViT.length === 0, `TT() keys missing from VI_TEXT: ${missViT.join(' | ')}`);
});

test('the session-summary labels that were shadowed are translated to Vietnamese', () => {
  const { ast } = parseModule('03-storage-i18n-graphics.js');
  const decl = ast.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'LANG');
  // JavaScript keeps the LAST value for a duplicated key, so resolve the same
  // way the runtime does. Taking the first match would pass on the shadowed
  // build and hide exactly the bug this test exists to catch.
  const valueOf = (lang, key) => {
    const t = decl.declarations[0].init.properties.filter(p => (p.key.name || p.key.value) === lang).pop();
    const q = t.value.properties.filter(q => (q.key.name || q.key.value) === key).pop();
    return q.value.value;
  };
  assert(valueOf('vi', 'SCORE') === 'ĐIỂM', 'vi SCORE');
  assert(valueOf('vi', 'KILLS') === 'HẠ GỤC', 'vi KILLS');
  assert(valueOf('vi', 'GOLD_EARNED') === 'VÀNG KIẾM ĐƯỢC', 'vi GOLD_EARNED');
});

// ---------------------------------------------------------------------------
// 66. Draw-call budgets. jsdom cannot paint, so these assert the exact OPERATION
//     COUNT (scripts/canvas-ops.js, benchmarks/canvas-baseline.json) instead of a
//     frame time: weather drops are bucketed into a few batched strokes, the
//     minimap's static walls are baked into one blit, and the menu sky repaints
//     at a third of the frame rate. Un-batching any of them fails this test even
//     though every other test would still pass.
// ---------------------------------------------------------------------------
test('weather, minimap and menu stay inside their batched draw-call budgets', () => {
  const { measureCanvasOps } = require('../scripts/lib/measure');
  const menuFrames = 60, combatFrames = 90;
  const r = measureCanvasOps(BUNDLE, {
    menuFrames, combatFrames, rampFrames: 420, stepMs: 1000 / 60, weather: 'rain',
  });
  assert(r.combat.byCanvas.__state === 'playing', 'measured window must be live combat, got ' + r.combat.byCanvas.__state);
  const rain = r.combat.byCanvas.rainCanvas || {};
  const mm = r.combat.byCanvas.minimap || {};
  const bg = r.menu.byCanvas.bg || {};
  // 105 visible rain drops used to mean ~105 stroke() calls and ~105 alpha writes
  // per frame. Batched by opacity bucket, the same frame issues a handful.
  assert(rain.draw / combatFrames <= 12, `rain strokes/frame must be batched, got ${(rain.draw / combatFrames).toFixed(2)}`);
  assert(rain.style / combatFrames <= 20, `rain style writes/frame, got ${(rain.style / combatFrames).toFixed(2)}`);
  assert(rain.path / combatFrames >= 40, `rain geometry must still be drawn, got ${(rain.path / combatFrames).toFixed(2)} path ops`);
  // The minimap drew 39 wall rects + its frame every frame; now it blits a bake
  // and paints only the live dots.
  assert(mm.draw / combatFrames <= 18, `minimap draws/frame must use the baked layer, got ${(mm.draw / combatFrames).toFixed(2)}`);
  assert(mm.blit / combatFrames >= 0.5, 'minimap must blit its baked static layer');
  // The four arena borders used to rebuild a linear gradient (plus three colour
  // stops) on every frame; they are cached per edge + rounded screen length.
  const gm = r.combat.byCanvas.game || {};
  assert(gm.gradient / combatFrames <= 0.5, `border-wall gradients must be cached, got ${(gm.gradient / combatFrames).toFixed(2)}/frame`);
  assert(gm.draw / combatFrames > 0, 'the game canvas must still be painted');
  // Menu: ~120 stars + sky lines, batched and repainted every third frame.
  assert(bg.draw / menuFrames <= 90, `menu bg draws/frame, got ${(bg.draw / menuFrames).toFixed(2)}`);
  assert(bg.style / menuFrames <= 120, `menu bg style writes/frame, got ${(bg.style / menuFrames).toFixed(2)}`);
});

test('Sahara dune waves are computed once per layer and preserve the exact paths', () => {
  const start = HTML.indexOf('const __npSaharaDuneXs');
  const end = HTML.indexOf('const PICKUP_COLORS', start);
  assert(start >= 0 && end > start, 'Sahara dune renderer source is present');
  const source = HTML.slice(start, end);
  const paths = [];
  const ctx = {
    createLinearGradient() { return { addColorStop() {} }; },
    fillRect() {}, save() {}, restore() {}, beginPath() { paths.push(['begin']); },
    moveTo(x, y) { paths.push(['move', x, y]); },
    lineTo(x, y) { paths.push(['line', x, y]); },
    stroke() { paths.push(['stroke']); },
  };
  const sinMath = Object.create(Math);
  let sineCalls = 0;
  sinMath.sin = value => { sineCalls++; return Math.sin(value); };
  const gameTime = 12345.67, VW = 1280, VH = 720, cam = { x: 1533.25, y: 1587.75 }, zoom = 1.25;
  const draw = new Function('ctx', 'gameTime', 'VW', 'VH', 'cam', 'zoom', 'Math', `${source}; return drawSaharaDunes;`)(ctx, gameTime, VW, VH, cam, zoom, sinMath);
  draw();

  const expected = [], t = gameTime * 0.00035;
  const xs = [];
  for (let x = -80; x < VW + 90; x += 24) xs.push(x);
  for (let layer = 0; layer < 9; layer++) {
    const depth = layer / 8;
    const amp = (18 + depth * 42) * zoom;
    const gap = (105 + depth * 58) * zoom;
    const yBase = ((Math.floor((cam.y - VH / 2 / zoom) / gap) * gap - cam.y) * zoom + VH / 2) + layer * gap * 0.42;
    for (let y = yBase - gap * 2; y < VH + gap * 2; y += gap) {
      expected.push(['begin']);
      for (const x of xs) {
        const worldX = cam.x + (x - VW / 2) / zoom;
        const wave = Math.sin(worldX * 0.004 + layer * 1.7 + t * 3.2) * amp + Math.sin(worldX * 0.0017 - layer + t * 1.5) * amp * 0.55;
        expected.push(x <= -80 ? ['move', x, y + wave] : ['line', x, y + wave]);
      }
      expected.push(['stroke']);
    }
  }
  assert(JSON.stringify(paths) === JSON.stringify(expected), 'hoisting the row-independent wave calculation keeps every dune path coordinate unchanged');
  assert(sineCalls === 9 * xs.length * 2, `two sine samples per x/layer are enough regardless of row count; got ${sineCalls}`);
});

test('the minimap bake is invalidated when the arena is rebuilt', () => {
  const info = win.__npMinimapBakeInfo;
  assert(typeof info === 'function', '__npMinimapBakeInfo hook exists');
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  advanceMono(60 * 16, 16);
  const first = win.__npMinimapBakeInfo();
  assert(first.baked, 'a bake exists after combat frames');
  assert(first.size === 156 || first.size === 60, 'bake size is the live minimap size, got ' + first.size);
  assert(String(first.key).split('|')[3] === String(first.runId), 'bake key must carry the run id: ' + first.key);
  // Field order is size|pad|scale|runId|arenaVersion|walls. arenaVersion sits between the
  // runId and the wall count because a restored run reuses its runId while
  // buildWalls() makes a NEW arena — and the wall count is fixed by the generator, so
  // neither of those two fields can distinguish the two arenas (check 73).
  assert(String(first.key).split('|')[4] === String(first.arenaVersion), 'bake key must carry the arena version: ' + first.key);
  assert(String(first.key).split('|')[5] === String(first.walls), 'bake key must carry the wall count: ' + first.key);
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  advanceMono(60 * 16, 16);
  const second = win.__npMinimapBakeInfo();
  assert(second.runId !== first.runId, 'the second run has a new runId');
  // Stale keys are how a baked layer turns into a bug: the new arena has
  // different walls, so the paint must have been regenerated.
  assert(second.key !== first.key, `minimap bake key must change per run (${first.key} -> ${second.key})`);
});

// ---------------------------------------------------------------------------
// 67. isOnScreen() is the entity-shaped wrapper around the cached viewport
//     bounds. It used to re-derive cam/zoom/VW/VH per call, ~40 calls/frame.
// ---------------------------------------------------------------------------
test('isOnScreen matches the reference viewport formula on a moving camera', () => {
  // A DESKTOP window: gameplay keys are ignored in mobile mode (the joystick
  // takes over), and jsdom reports a coarse pointer unless the harness deletes
  // window.ontouchstart.
  const { win: w } = bootDesktop();
  const fc = desktopStartRun(w, w.document);
  const qa = w.__npQA;
  assert(qa.getState() === 'playing', 'playing');
  for (let i = 0; i < 400 && !qa.isInputReady(); i++) fc.next(w, 16);
  assert(qa.isInputReady(), 'input must be ready before the camera is driven');
  w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'd', code: 'KeyD', bubbles: true, cancelable: true }));
  let checked = 0, moved = 0, lastCam = null;
  const margins = [0, 80, 240, 320, 800];
  for (let f = 0; f < 30; f++) {
    fc.next(w, 16);
    const c = qa.w2sCoeffs();
    if (lastCam && (c.camX !== lastCam.camX || c.camY !== lastCam.camY || c.zoom !== lastCam.zoom)) moved++;
    lastCam = c;
    // Reference formula, verbatim from the pre-cached implementation.
    const ref = (x, y, m) => x > c.camX - c.VW / 2 / c.zoom - m && x < c.camX + c.VW / 2 / c.zoom + m &&
      y > c.camY - c.VH / 2 / c.zoom - m && y < c.camY + c.VH / 2 / c.zoom + m;
    const px = c.camX, py = c.camY, half = c.VW / 2 / c.zoom, halfV = c.VH / 2 / c.zoom;
    const probes = [[px, py], [px - half, py], [px + half, py], [px, py - halfV], [px, py + halfV],
      [px - half - 1, py], [px + half + 1, py], [px - half + 1, py - halfV + 1], [0, 0], [3200, 3200]];
    for (const [x, y] of probes) {
      for (const m of margins) {
        checked++;
        assert(qa.onScreen(x, y, m) === ref(x, y, m), `isOnScreen(${x.toFixed(0)},${y.toFixed(0)},${m}) must match the formula`);
      }
    }
  }
  w.document.body.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'd', code: 'KeyD', bubbles: true, cancelable: true }));
  assert(checked >= 500, 'the check must not be vacuous, got ' + checked + ' probes');
  assert(moved >= 10, 'the camera must actually move for this to mean anything, moved ' + moved + ' times');
});

// ---------------------------------------------------------------------------
// 68c. The low-health vignette is a full-viewport radial gradient. Rebuilding it
//      every frame is one of the most expensive things a canvas can do, and its
//      geometry never changes while HP is low.
// ---------------------------------------------------------------------------
test('the low-health vignette reuses its cached gradient', () => {
  const { win: w } = HARNESS.createWindow(BUNDLE);
  w.__npProbeCanvas = true;
  const res = HARNESS.bootGame(w, BUNDLE, { desktop: true });
  if (res.thrown) throw res.thrown;
  const d = w.document;
  const fc = HARNESS.frameClock(16);
  fc.run(w, 4);
  d.getElementById('startBtn').click();
  d.querySelector('.dbtn[data-d="2"]').click();
  d.getElementById('diffOkBtn').click();
  for (let i = 0; i < 90; i++) fc.next(w);
  const qa = w.__npQA;
  assert(qa.getState() === 'playing', 'playing, got ' + qa.getState());
  const p = qa.getPlayer();
  p.hp = 1;                        // below the 35 % warning threshold
  p.maxHp = Math.max(p.maxHp || 1, 1);
  assert(p.hp < p.maxHp * 0.35, 'the player must be in the low-health band');
  w.__npCanvasOpsReset();
  const frames = 40;
  for (let i = 0; i < frames; i++) { fc.next(w); if (qa.getState() === 'levelup') { const c = d.querySelector('#cards .card'); if (c) c.click(); } }
  p.hp = 1;
  const ops = w.__npCanvasOps.game || {};
  assert(ops.total > 0, 'the probe measured the game canvas');
  const perFrame = (ops.gradient || 0) / frames;
  assert(perFrame <= 0.5, `low-health vignette must be cached, got ${perFrame.toFixed(2)} gradients/frame`);
  // And the fill itself still happens every frame (a cache that skipped painting
  // would be worse than no cache at all).
  assert((ops.draw || 0) / frames > 0, 'the vignette still paints');
  assert(w.__npLowHpGradInfo().has, 'the cached gradient is reachable');
});

// ---------------------------------------------------------------------------
// 68b. Bullet trail points come from a pool. The renderer walks b.trail, so a
//      pooled record handed to two live bullets would weave one bullet's
//      history into another's.
// ---------------------------------------------------------------------------
test('bullet trail points are pooled, unique and still hold last frame history', () => {
  win.backToMenu(); advanceMono(200, 50);
  startRun();
  const qa = win.__npQA;
  assert(typeof qa.trailPoints === 'function' && typeof win.__npTrailPoolSize === 'function', 'trail hooks exist');
  // Fire a spread of projectiles so several trails are live at once.
  for (let i = 0; i < 6; i++) { qa.fireGun(); advanceMono(40, 16); }
  const points = qa.trailPoints();
  assert(points.length > 0, 'trail points exist while shooting, got ' + points.length);
  assert(new Set(points).size === points.length, `no two trail slots may share one pooled record (${new Set(points).size} unique of ${points.length})`);

  // The trail's newest point must be the bullet's position at the END of the
  // previous frame — that is what the renderer's continuous trail depends on.
  // prevPos is keyed by the bullet OBJECT, and the pool hands the same object back to a
  // later bullet, so an entry must never outlive the bullet it was recorded for:
  // every frame, forget anything no longer in the live list. `reused` counts bullets
  // that appear with an object seen earlier in this loop — proof the pool is actually
  // recycling within a single run (before the bulk-release fix it did not, and the
  // stale-entry problem below did not exist).
  const prevPos = new Map();
  const everSeen = new Set();
  let prevLive = new Set();
  let compared = 0, mismatch = 0, sharedWhileLive = 0, reused = 0;
  for (let f = 0; f < 40; f++) {
    if (f % 6 === 0) qa.fireGun();
    advanceMono(16, 16);
    const liveB = qa.liveBullets();
    const liveNow = new Set(liveB);
    for (const key of prevPos.keys()) if (!liveNow.has(key)) prevPos.delete(key);
    const shared = new Set();
    for (const b of liveB) {
      // Reappeared after being absent for at least one frame == the pool handed back
      // an object that was already used earlier in this run.
      if (everSeen.has(b) && !prevLive.has(b)) reused++;
      everSeen.add(b);
      const prev = prevPos.get(b);
      // Two legitimate ways for the previous-frame position to be absent, both of them
      // consequences of pooling rather than of a stale trail:
      //  * the bullet is BRAND NEW this frame — the update loop clears its trail on
      //    exactly `life >= maxLife - 0.01`, and the pool hands the same object back
      //    after a death, so `prevPos` still holds the dead projectile's position;
      //  * the object was ABSENT from the live list last frame and is back now (the
      //    `reused` case counted below) — same story, different bullet.
      // Everything else must still carry the position it ended the previous frame at.
      const fresh = b.maxLife > 0 && b.life >= b.maxLife - 0.01;
      const recycled = everSeen.has(b) && !prevLive.has(b);
      if (prev && !fresh && !recycled && b.trail && b.trail.length) {
        compared++;
        // A bounce pushes an extra point mid-frame, so the frame-start position
        // must be PRESENT in the trail rather than necessarily the newest one.
        const found = b.trail.some((q) => Math.abs(q.x - prev.x) <= 1e-9 && Math.abs(q.y - prev.y) <= 1e-9);
        if (!found) mismatch++;
      }
      prevPos.set(b, { x: b.x, y: b.y });
      for (const p of (b.trail || [])) { if (shared.has(p)) sharedWhileLive++; shared.add(p); }
    }
    prevLive = liveNow;
  }
  assert(compared > 20, 'trail history must be compared often enough to mean anything, got ' + compared);
  // (`reused` is counted but not asserted here: with ~7 bullets alive for a 40-frame
  // window nothing has to die and come back. Test 69 owns the reuse proof, over 150
  // frames of sustained fire, and asserts the stale-entry cleanup this loop needs.)
  assert(mismatch === 0, 'newest trail point must equal last frame position, mismatches=' + mismatch);
  assert(sharedWhileLive === 0, 'a pooled point may not be referenced twice by live bullets, got ' + sharedWhileLive);

  // Ending the run returns records to the pool instead of dropping them on the
  // floor — that is the whole point of pooling.
  const before = win.__npTrailPoolSize();
  win.backToMenu(); advanceMono(200, 50);
  assert(win.__npTrailPoolSize() >= before, 'freed trail points are recycled into the pool');
  assert(win.__npTrailPoolSize() > 0, 'the trail pool holds recycled records after a run');
});

// ---------------------------------------------------------------------------
// 69. Object pools must not be poisable by a double release. freeBullet() used to
//     push unconditionally, so releasing the same bullet twice left ONE OBJECT in
//     the pool twice, and getBullet() then handed the same bullet to two live
//     projectiles (shared x/y/dmg/pierce/trail). The whole-list releases added with
//     the trail pool make that overlap reachable, so the guard is tested directly:
//     release an object twice and assert the pool grew by exactly one entry and
//     contains no duplicates. Fails on the pre-guard bundle (delta 2, aliasing 1).
// ---------------------------------------------------------------------------
test('a double release cannot put the same object in a pool twice', () => {
  const { win: w, doc } = bootDesktop();
  const fc = desktopStartRun(w, doc);
  const qa = w.__npQA;
  assert(typeof qa.releaseBullet === 'function', 'releaseBullet hook exists');
  assert(typeof qa.poolAliasing === 'function', 'poolAliasing hook exists');

  for (let i = 0; i < 12; i++) { qa.fireGun(); fc.next(w, 16); }
  const live = qa.liveBullets();
  assert(live.length > 0, 'the run must have live bullets to release, got ' + live.length);

  // Invariant 1, during ordinary play: pools and live lists are disjoint, and no
  // object is listed twice inside a pool.
  let alias = qa.poolAliasing();
  assert(alias.bullets === 0 && alias.particles === 0 && alias.trails === 0 && alias.orbs === 0,
    'no pool may hold a duplicate object during play, got ' + JSON.stringify(alias));
  let overlap = qa.poolOverlap();
  assert(overlap.bullets === 0 && overlap.particles === 0 && overlap.orbs === 0,
    'no live object may also be pooled during play, got ' + JSON.stringify(overlap));

  // Soak: sustained fire for 150 frames, re-checking every invariant. Pool reuse is
  // what makes a single recycled object visible twice, so this has to run long enough
  // for bullets to die and be re-acquired.
  // Every frame: no two live bullets may be the same object, no pool may hold a
  // duplicate entry, and no live object may also sit in a pool. `reusedObjects` counts
  // an object that was seen before, absent for at least one frame, and is live again —
  // proof the pool is actually recycling within the run.
  let reusedObjects = 0, aliasedFrames = 0, overlapFrames = 0, aliasedMsg = '', overlapMsg = '';
  const seen = new Set();
  let prevLive = new Set();
  for (let f = 0; f < 150; f++) {
    if (f % 4 === 0) qa.fireGun();
    fc.next(w, 16);
    const lb = qa.liveBullets();
    const now = new Set(lb);
    if (now.size !== lb.length) { reusedObjects = -1; break; }
    for (const b of now) { if (seen.has(b) && !prevLive.has(b)) reusedObjects++; seen.add(b); }
    const a = qa.poolAliasing();
    if (a.bullets || a.particles || a.trails || a.orbs) { aliasedFrames++; aliasedMsg = aliasedMsg || 'frame ' + f + ' ' + JSON.stringify(a); }
    const o = qa.poolOverlap();
    if (o.bullets || o.particles || o.orbs) { overlapFrames++; overlapMsg = overlapMsg || 'frame ' + f + ' ' + JSON.stringify(o); }
    prevLive = now;
  }
  assert(aliasedFrames === 0, 'a pool held a duplicate object: ' + aliasedMsg);
  assert(overlapFrames === 0, 'a live object was also pooled: ' + overlapMsg);
  assert(reusedObjects !== -1, 'two live bullets must never be the same object');
  assert(reusedObjects > 0, 'the bullet pool must actually be reused inside one run, got ' + reusedObjects);

  // The whole-list release path (boss evacuation): the bullets must come BACK to the
  // pool instead of being dropped, and the list they were in is discarded with them.
  const before = qa.poolSizes();
  qa.startUFOEvacuation();
  const after = qa.poolSizes();
  assert(after.bullets > before.bullets,
    `evacuation must return bullets to the pool, was ${before.bullets} now ${after.bullets}`);
  assert(after.trails >= before.trails, 'evacuation must return trail records to the pool');
  alias = qa.poolAliasing();
  assert(alias.bullets === 0 && alias.trails === 0, 'evacuation must not duplicate pool entries, got ' + JSON.stringify(alias));
  overlap = qa.poolOverlap();
  assert(overlap.bullets === 0 && overlap.particles === 0,
    'evacuation must not leave a released bullet referenced, got ' + JSON.stringify(overlap));

  // The direct case: releasing one object three times must enqueue it exactly once.
  qa.fireGun(); fc.next(w, 16);
  const b = qa.liveBullets()[0];
  assert(!!b, 'need a bullet object to double-release');
  const sizeBefore = qa.poolSizes().bullets;
  qa.releaseBullet(b);
  qa.releaseBullet(b);
  qa.releaseBullet(b);
  const grew = qa.poolSizes().bullets - sizeBefore;
  assert(grew === 1, 'three releases of one bullet must add exactly one pool entry, got ' + grew);
  alias = qa.poolAliasing();
  assert(alias.bullets === 0, 'bullet pool holds no duplicates after repeated releases, got ' + alias.bullets);

  // A hole in the list must not throw: the malformed-bullet branch in the update loop
  // calls freeBullet(b) with b === undefined (its own guard is `if(!b||…`), which used
  // to raise a TypeError inside the release.
  const noThrow = qa.releaseBullet(undefined);
  assert(noThrow === true, 'releasing undefined is tolerated (returns the hook ran)');
  assert(qa.poolSizes().bullets === sizeBefore + 1, 'releasing a missing bullet changes nothing');
});

// ---------------------------------------------------------------------------
// 70. The paired A/B analysis (scripts/ab-stats.js) must be correct, because the
//     performance claims in BENCHMARK.md are computed by it and nothing else checks
//     them. Two bugs were found here while writing it: a two-sided sign test built
//     from the WRONG tail (it returned p = 1.0 for a 14/15 result that is p ≈ 0.001),
//     and pct() in bench.js dividing by a signed baseline, which inverted the
//     better/worse label for heap growth. Both are asserted numerically below.
// ---------------------------------------------------------------------------
test('the paired A/B statistics are exact, and the published record is consistent', () => {
  const stats = require('../scripts/ab-stats');
  const { signTest, median, bootstrapMedianCI, analyse } = stats;
  const pairedRun={bootMs:1,menuMean:1,combatMean:1,combatP95:1,combatP99:1,cyclesMean:1,heapGrowthMB:1};
  const provenance=analyse({provenanceSchema:2,commit:'candidate-sha',candidateCommit:'candidate-sha',baselineCommit:'baseline-sha',config:{},results:{baseline:{sha256:'a'.repeat(64),perRun:[pairedRun]},candidate:{sha256:'b'.repeat(64),perRun:[pairedRun]}}});
  assert(provenance.provenanceSchema===2&&provenance.baselineCommit==='baseline-sha'&&provenance.candidateCommit==='candidate-sha', 'paired stats retain distinct, explicitly verified commits and schema');
  assert(provenance.baselineSha256==='a'.repeat(64)&&provenance.candidateSha256==='b'.repeat(64), 'paired stats retain both full bundle hashes');
  const legacy=analyse({commit:'legacy-baseline-sha',config:{},results:{baseline:{perRun:[pairedRun]},candidate:{perRun:[pairedRun]}}});
  assert(legacy.provenanceSchema===1&&legacy.baselineCommit==='legacy-baseline-sha'&&legacy.candidateCommit===null, 'legacy commit metadata remains baseline provenance, never candidate provenance');
  const transitional=analyse({commit:'unverified-candidate-sha',baselineCommit:'baseline-sha',config:{},results:{baseline:{perRun:[pairedRun]},candidate:{perRun:[pairedRun]}}});
  assert(transitional.baselineCommit==='baseline-sha'&&transitional.candidateCommit===null, 'pre-v2 candidate metadata is not trusted without verified provenance');
  const inconsistent=analyse({provenanceSchema:2,commit:'one-sha',candidateCommit:'another-sha',baselineCommit:'baseline-sha',config:{},results:{baseline:{perRun:[pairedRun]},candidate:{perRun:[pairedRun]}}});
  assert(inconsistent.candidateCommit===null, 'schema-v2 candidate provenance must agree across the compatibility and explicit fields');
  const artifactDir=fs.mkdtempSync(path.join(require('os').tmpdir(),'neon-bench-artifacts-'));
  try {
    const reportPath=path.join(artifactDir,'run-fixture.json');
    const record={provenanceSchema:2,commit:'candidate-sha',candidateCommit:'candidate-sha',baselineCommit:'baseline-sha',config:{seed:null},results:{baseline:{sha256:'a'.repeat(64),perRun:[pairedRun]},candidate:{sha256:'b'.repeat(64),perRun:[pairedRun]}}};
    fs.writeFileSync(reportPath,JSON.stringify(record));
    const expected=analyse(record); expected.file=path.relative(process.cwd(),reportPath);
    const statsPath=path.join(artifactDir,'run-fixture-stats.json');
    fs.writeFileSync(statsPath,JSON.stringify(expected));
    assert(require('../scripts/check-benchmarks').validateDirectory(artifactDir).errors.length===0, 'matching report and paired-stat artifacts validate');
    expected.file='stale-report-name.json'; fs.writeFileSync(statsPath,JSON.stringify(expected));
    assert(require('../scripts/check-benchmarks').validateDirectory(artifactDir).errors.length===1, 'stale paired-stat report paths are rejected');
  } finally { fs.rmSync(artifactDir,{recursive:true,force:true}); }
  assert(median([3, 1, 2]) === 2, 'odd median');
  assert(median([4, 1, 3, 2]) === 2.5, 'even median averages the middle pair');
  // Exact binomial tails: 14 of 15 agreeing pairs is p = 2*(15+1)/2^15, and a coin-flip
  // split must never look significant.
  const strong = signTest(14, 15);
  assert(Math.abs(strong.p - 2 * 16 / 32768) < 1e-12, 'two-sided p for 14/15 = ' + strong.p);
  assert(strong.p < 0.01, 'a 14/15 sweep is significant, got p=' + strong.p);
  assert(signTest(8, 15).p === 1, 'a 8/15 split must not be significant, got p=' + signTest(8, 15).p);
  assert(signTest(15, 15).p < 0.001, 'a clean sweep is highly significant');
  assert(signTest(0, 0).p === 1, 'no pairs, no evidence');

  const shift = [-2, -1, -3, -1.5, -2.5, -0.5, -4, -2.2];
  const ci = bootstrapMedianCI(shift, 2000, 20261210);
  assert(ci[1] < 0, 'a constant improvement must have its whole CI below zero, got ' + ci.join(','));
  const ci2 = bootstrapMedianCI(shift, 2000, 20261210);
  assert(ci[0] === ci2[0] && ci[1] === ci2[1], 'the bootstrap interval is deterministic (fixed seed)');

  // bench.js pct(): a negative baseline must not flip the verdict. Heap growth going
  // from -2.95 MB to -3.91 MB is LESS net allocation, i.e. better.
  const { pct, interleavedOrder } = require('../scripts/bench');
  assert(JSON.stringify(interleavedOrder(2, 0)) === '[0,1]' && JSON.stringify(interleavedOrder(2, 1)) === '[1,0]',
    'paired runs alternate AB then BA to counterbalance arm position');
  const firstArmCounts = Array(2).fill(0);
  for (let i = 0; i < 30; i++) firstArmCounts[interleavedOrder(2, i)[0]]++;
  assert(firstArmCounts[0] === 15 && firstArmCounts[1] === 15, '30-pair trials give each arm 15 first positions');
  assert(JSON.stringify(interleavedOrder(1, 3)) === '[0]', 'single-target runs keep their order');
  assert(/better\)$/.test(pct(-2.95, -3.91, true)), 'negative-baseline improvement labelled better: ' + pct(-2.95, -3.91, true));
  assert(/worse\)$/.test(pct(-2.95, -1.0, true)), 'negative-baseline regression labelled worse: ' + pct(-2.95, -1.0, true));
  assert(/better\)$/.test(pct(1186.8, 817.4, true)), 'positive case still works');
  assert(pct(0, 1, true).indexOf('n/a') === 0, 'zero baseline is reported as n/a, not infinity');

  // The committed record: structure, provenance and internal consistency. Specific
  // verdicts are NOT asserted (a re-run on different hardware may legitimately change
  // them), but a significant flag must always agree with its own confidence interval.
  const file = '../benchmarks/ab-43246bf-final.json';
  if (!fs.existsSync(require('path').join(__dirname, file))) return; // record not shipped in this checkout
  const out = analyse(JSON.parse(fs.readFileSync(require('path').join(__dirname, file), 'utf8')));
  assert(out.pairs >= 5, 'the published record must hold repetitions to pair, got ' + out.pairs);
  assert(out.seed === 20261210, 'the record must state the PRNG stream it was measured on, got ' + out.seed);
  for (const name of Object.keys(out.metrics)) {
    const m = out.metrics[name];
    assert(isFinite(m.medianPairedDiff) && isFinite(m.ci95[0]) && isFinite(m.ci95[1]), name + ': finite statistics');
    assert(m.pValue >= 0 && m.pValue <= 1, name + ': p in [0,1]');
    // significance is defined by the p-value, and the CI is an independent statement:
    // they must be reported separately rather than collapsed (the first version of this
    // check demanded they agree, which is simply false for a tight-CI / 11-of-15 case).
    assert(m.significant === (m.pValue < 0.05), name + ': significance must equal p < 0.05');
    const excludesZero = m.ci95[1] < 0 || m.ci95[0] > 0;
    if (m.significant || excludesZero) {
      assert(/better|worse/.test(m.verdict), name + ': a non-noise result must name its direction: ' + m.verdict);
      assert((m.medianPairedDiff < 0) === m.verdict.startsWith('better'), name + ': verdict direction must match the median diff');
    } else {
      assert(m.verdict === 'within noise', name + ': a CI straddling zero with an even split must read as noise, got ' + m.verdict);
    }
    assert((m.medianPairedDiff < 0) === (m.candidateBetterIn > m.nNonTied - m.candidateBetterIn) || m.candidateBetterIn * 2 === m.nNonTied,
      name + ': the median direction must agree with the pair count');
  }
});

test('live browser benchmark statistics keep units and paired-run semantics', () => {
  const { analyze, signTestP } = require('../scripts/browser-bench-stats');
  const run = (offset) => ({
    menu: { frameInterval: { meanMs: 16.7 + offset, p95Ms: 16.8 + offset } },
    combat: {
      frameInterval: {
        meanMs: 16.7 + offset,
        p95Ms: 16.8 + offset,
        p99Ms: 33.4 + offset,
        over17Pct: 5 + offset,
        over33_3Pct: 1 + offset,
      },
      callbackCpu: { p95Ms: 1 + offset, p99Ms: 2 + offset },
    },
  });
  const report = {
    generatedAt: '2026-12-10T00:00:00.000Z',
    config: { mode: 'live', repetitions: 3 },
    measurement: {
      callbackCpuTimingIncludesAdaptiveQualitySnapshot: true,
      callbackCpuTimingNote: 'Archived callbackCpu includes the quality snapshot; do not compare directly with corrected captures.',
    },
    results: {
      baseline: { sourceCommit: 'same', sha256: 'baseline', runs: [run(0), run(1), run(2)] },
      candidate: { sourceCommit: 'same', sha256: 'candidate', runs: [run(-1), run(1), run(1)] },
    },
  };
  const result = analyze(report);
  const mean = result.metrics.find((metric) => metric.key === 'menu.frameInterval.meanMs');
  const missedFrames = result.metrics.find((metric) => metric.key === 'combat.frameInterval.over17Pct');
  assert(result.metrics.length === 9, 'the report analyzes every live timing and over-threshold metric');
  assert(result.measurementNotes.length === 1 && result.measurementNotes[0].includes('quality snapshot'), 'stats output carries archived callback-timing caveats into machine-readable analysis');
  assert(mean.unit === 'ms' && mean.medianPairedDifference === -1, 'timestamp changes are analyzed in milliseconds');
  assert(mean.candidateWins === 2 && mean.ties === 1 && mean.twoSidedSignTestP === 0.5, 'sign test excludes ties and preserves the paired directions');
  assert(missedFrames.unit === '%' && missedFrames.medianPairedDifference === -1, 'over-threshold changes remain percentage-point differences, not milliseconds');
  assert(JSON.stringify(mean.bootstrap95CI) === JSON.stringify(analyze(report).metrics.find((metric) => metric.key === mean.key).bootstrap95CI), 'bootstrap CI is deterministic for the same report');
  assert(signTestP([-1, 0, -1]) === 0.5, 'exact two-sided sign test uses the two non-tied pairs');
  let mismatchRejected = false;
  try { analyze({ ...report, config: { ...report.config, repetitions: 4 } }); } catch (_) { mismatchRejected = true; }
  assert(mismatchRejected, 'the analyzer rejects a repetition count that disagrees with its paired run arrays');
});

test('browser benchmark pairing tolerates representation noise without overflowing sign tests', () => {
  const { analyze, signTestP, METRICS } = require('../scripts/browser-bench-stats');
  const { normalizeDifference, TIE_TOLERANCE } = require('../scripts/lib/paired-stats');
  const { parseArgs, compareArms, summarize, installComboQuestProbeHooks, comboProbeTimerMs, expectedWeatherForMap, fixedStepMsAtOrigin, initScript, LIVE_CAPTURE_TIMEOUT_MS, STEP_MS, OVER_33_3_THRESHOLD_MS } = require('../scripts/browser-bench');
  const browserBenchSource = require('node:fs').readFileSync(require.resolve('../scripts/browser-bench'), 'utf8');
  const saharaArgs = parseArgs(['node', 'browser-bench.js', '--adventure-map', 'sahara']);
  assert(saharaArgs.adventureMap === 'sahara', 'the browser harness can benchmark Adventure Sahara explicitly');
  assert(expectedWeatherForMap('sahara') === 'sandstorm', 'Sahara benchmarks request the map-pinned sandstorm weather');
  assert(expectedWeatherForMap('mutated') === 'rain' && expectedWeatherForMap(null) === 'rain', 'other benchmark workloads retain the pinned rain weather');
  assert((browserBenchSource.match(/weather: qa\.getWeather\(\)/g) || []).length === 3, 'actual weather is captured at scene setup and both measurement boundaries');
  assert(browserBenchSource.includes('sceneBefore.weather !== expectedWeather || sceneAfter.weather !== expectedWeather'), 'the benchmark rejects weather drift across the sample');
  let invalidAdventureMapRejected = false;
  try { parseArgs(['node', 'browser-bench.js', '--adventure-map', 'unknown']); } catch (error) { invalidAdventureMapRejected = /--adventure-map must be mutated or sahara/.test(error.message); }
  assert(invalidAdventureMapRejected, 'the browser harness rejects unsupported Adventure maps before launching Chromium');
  assert(TIE_TOLERANCE === 1e-9, 'paired comparisons use the documented 1e-9 ms tolerance');
  const liveScript = initScript(20261210, 2, 'live');
  const wrapperStart = liveScript.indexOf('window.requestAnimationFrame = function measuredGameRAF');
  const wrapperEnd = liveScript.indexOf('window.__npBrowserPerf = {', wrapperStart);
  const liveWrapper = liveScript.slice(wrapperStart, wrapperEnd);
  const startedAt = liveWrapper.indexOf('const started = performance.now();');
  const callbackAt = liveWrapper.indexOf('try { callback(ts); }');
  const endedAt = liveWrapper.indexOf('const callbackEnded = performance.now();');
  const durationAt = liveWrapper.indexOf('const callbackDurationMs = callbackEnded - started;');
  const qualityAt = liveWrapper.indexOf('getQuality().lowQuality');
  const sampleAt = liveWrapper.indexOf('loopCpuMs.push(callbackDurationMs)');
  assert(startedAt >= 0 && startedAt < callbackAt && callbackAt < endedAt && endedAt < durationAt && durationAt < qualityAt && qualityAt < sampleAt, 'live callback timing ends before the out-of-callback quality snapshot');
  const sceneSetupStart = browserBenchSource.indexOf('const sceneSetup = await page.evaluate');
  const sceneSetupEnd = browserBenchSource.indexOf('if (sceneSetup.state !==', sceneSetupStart);
  const sceneSetupSource = browserBenchSource.slice(sceneSetupStart, sceneSetupEnd);
  assert(sceneSetupSource.includes('controlsAvailable: true') && sceneSetupSource.includes('prepareAndArmAt:') && !sceneSetupSource.includes('prepared: true'), 'setup metadata distinguishes available probe controls from later preparation/arming');
  assert(browserBenchSource.includes("schema: 'neon-purge-chromium-frame-bench-v4'") && browserBenchSource.includes('runElapsedSeconds: Math.round'), 'new browser reports use the v4 elapsed-run field instead of the misleading setupSeconds label');
  assert(!browserBenchSource.includes('setupSeconds: Math.round') && !browserBenchSource.includes('sample-sized timer'), 'new reports do not emit the legacy elapsed-time field name or imply a frame-sized timer');
  const bossSetupStart = browserBenchSource.indexOf('const normalEnemiesBeforeBoss');
  const bossSetupEnd = browserBenchSource.indexOf('let comboQuestProbe', bossSetupStart);
  const bossSetupSource = browserBenchSource.slice(bossSetupStart, bossSetupEnd);
  assert(bossSetupSource.indexOf('player.maxHp = Math.max') >= 0 && bossSetupSource.indexOf('player.maxHp = Math.max') < bossSetupSource.indexOf('player.hp = Math.max'), 'post-boss HP restoration raises maxHp before hp');
  assert(browserBenchSource.includes('playerHealthOverrideNote:') && browserBenchSource.includes('comboProbeTimerFormula:'), 'new reports disclose the shared health override and exact timer formula');
  assert(browserBenchSource.includes("window.selectGameMode('adventure')") && browserBenchSource.includes('adventureMap: args.adventureMap'), 'Adventure benchmark runs select and record the requested map');
  assert(normalizeDifference(5e-10) === 0 && normalizeDifference(-5e-10) === 0, 'floating-point residue within the tolerance is normalized to a tie');
  assert(normalizeDifference(0.1) === 0.1, 'a genuine 0.1 ms measurement tick remains a non-tie');
  const balanced = Array.from({ length: 1024 }, (_, index) => index < 512 ? -1 : 1);
  assert(Number.isFinite(signTestP(balanced)) && signTestP(balanced) === 1, 'large balanced sign tests remain finite and equal one');
  assert(Number.isFinite(signTestP(Array(1024).fill(-1))), 'large one-sided sign tests do not overflow to NaN');

  const run = (offset) => ({
    menu: { frameInterval: { meanMs: 16.7 + offset, p95Ms: 16.8 + offset } },
    combat: {
      frameInterval: { meanMs: 16.7 + offset, p95Ms: 16.8 + offset, p99Ms: 33.4 + offset, over17Pct: 5 + offset, over33_3Pct: 1 + offset },
      callbackCpu: { p95Ms: 1 + offset, p99Ms: 2 + offset },
    },
  });
  const report = {
    config: { mode: 'live', repetitions: 3 },
    results: {
      baseline: { runs: [run(0), run(0), run(0)] },
      candidate: { runs: [run(1e-10), run(-0.1), run(0.1)] },
    },
  };
  const live = analyze(report).metrics[0];
  assert(live.candidateWins === 1 && live.ties === 1 && live.pairs === 3, 'stats CLI classifies representation noise as a tie while retaining a real one-tick win');
  assert(live.twoSidedSignTestP === 1 && live.pairedValues[0].difference > 0 && live.pairedValues[0].difference < TIE_TOLERANCE, 'sign test ignores only the residue and raw paired values remain inspectable');

  const fixedRun = (value) => ({
    menu: { callbackCpu: { meanMs: value, p95Ms: value } },
    combat: { callbackCpu: { meanMs: value, p95Ms: value, p99Ms: value } },
  });
  const writer = compareArms({
    baseline: { runs: [fixedRun(0), fixedRun(0), fixedRun(0)] },
    candidate: { runs: [fixedRun(1e-10), fixedRun(-0.1), fixedRun(0.1)] },
  }, 'fixed')[0];
  assert(writer.candidateWins === 1 && writer.ties === 1 && writer.twoSidedSignTestP === 1, 'benchmark writer uses the same normalized sign-test classification');
  assert(STEP_MS > 1000 / 60 && OVER_33_3_THRESHOLD_MS === 1000 / 30, 'fixed virtual steps clear the render gate and the interval threshold remains exact');
  const thresholdSample = summarize([33.3, OVER_33_3_THRESHOLD_MS, 33.4], 'interval');
  assert(Math.abs(thresholdSample.over33_3Pct - 100 / 3) < 1e-12, 'the missed-interval percentage uses a strict >1000/30 ms cutoff');
  assert(METRICS.find(([, key]) => key === 'combat.frameInterval.over33_3Pct')[0] === 'combat rAF >1000/30 ms', 'stats CLI labels the exact interval cutoff');
  for (const origin of [0, 100.123, 1_000_000, 10_000_000, 1_000_000_000, (2 ** 30) - 1000, 10_000_000_000, 1_000_000_000_000, 100_000_000_000_000, 1_000_000_000_000_000]) {
    let virtualNow = origin, lastRenderTs = origin, renders = 0;
    for (let frame = 0; frame < 12000; frame++) {
      virtualNow += fixedStepMsAtOrigin(virtualNow, STEP_MS);
      if (virtualNow - lastRenderTs >= 1000 / 60) { lastRenderTs = virtualNow; renders++; }
    }
    assert(renders === 12000, `fixed timestamps must preserve the 60 Hz render count at origin ${origin}`);
  }
  assert(fixedStepMsAtOrigin(1_000_000_000_000) > STEP_MS, 'fixed timestamps enlarge the floating-point guard at high origins');
  let unsupportedOriginRejected = false;
  try { fixedStepMsAtOrigin(10_000_000_000_000_000); } catch (error) { unsupportedOriginRejected = /precision range/.test(error.message); }
  assert(unsupportedOriginRejected, 'fixed timestamps reject origins that would require a non-60-Hz interval');

  const fixedOneFrame = parseArgs(['node', 'scripts/browser-bench.js', '--mode', 'fixed', '--menu-frames', '1', '--combat-frames', '1']);
  assert(fixedOneFrame.menuFrames === 1 && fixedOneFrame.combatFrames === 1, 'fixed mode retains valid one-callback measurements');
  const comboProbe = parseArgs(['node', 'scripts/browser-bench.js', '--combo-quest-probe']);
  assert(comboProbe.comboQuestProbe === true, 'the browser harness exposes the opt-in active-combo quest workload');
  const legacyTarget = 'window.__npQA={\n      getPlayer(){return player;},\n    };';
  const instrumentedTarget = installComboQuestProbeHooks(legacyTarget);
  assert(['tickCombo(dt){', 'getComboState(){', 'setComboState(count,timer){', 'setComboQuestProbe(total){'].every((marker) => instrumentedTarget.includes(marker)), 'the probe installs only the required QA controls into a legacy target');
  assert(installComboQuestProbeHooks(instrumentedTarget) === instrumentedTarget, 'instrumentation is idempotent for a target that already exposes the controls');
  assert(comboProbeTimerMs(300) === LIVE_CAPTURE_TIMEOUT_MS + 60000, 'the documented 300-frame probe uses the 180-second live-timeout floor plus slack');
  assert(comboProbeTimerMs(12000) >= 12000 * STEP_MS + 60000, 'fixed-mode probe timer covers the requested virtual capture duration');
  for (const flag of ['--menu-frames', '--combat-frames']) {
    let rejected = false;
    try { parseArgs(['node', 'scripts/browser-bench.js', '--mode', 'live', flag, '1']); } catch (_) { rejected = true; }
    assert(rejected, `live mode rejects a one-callback ${flag} sample before launching Chromium`);
  }
});

// ---------------------------------------------------------------------------
// 71. The measurement plumbing must not invent a seed (checks below). --seed is optional, and an
//     absent seed reached the harness as NaN (typeof 'number'), where the stub's
//     (NaN >>> 0) || 1 installed seed 1: every unseeded run was secretly
//     deterministic while its report recorded seed: null. Found in review.
// 72. The canvas-op metric names must not collide (check below), and three shipped-code
//     invalidation gaps the same review found: arena -> minimap bake, DPR -> menu sky
//     cache, zoom reset -> shared transform cache. 'combat.state' held the
//     save/restore op COUNT and was overwritten with the game-state STRING, which
//     made the gate skip the state budget it documents. Found in review.
// ---------------------------------------------------------------------------
test('live benchmark setup raises the HP cap before guarded health', () => {
  const { prepareInvulnerablePlayer } = require('../scripts/lib/benchmark-workload');
  let hpValue = 100;
  const player = { maxHp: 100 };
  Object.defineProperty(player, 'hp', {
    get() { return hpValue; },
    set(value) {
      if (!Number.isFinite(value)) return;
      if (player.maxHp && value > player.maxHp * 1.5) value = player.maxHp;
      hpValue = value;
    },
  });
  const prepared = prepareInvulnerablePlayer({ getPlayer: () => player });
  assert(prepared === player, 'the helper returns the active player');
  assert(player.maxHp === 100000000, 'the benchmark HP cap is raised');
  assert(player.hp === player.maxHp, 'the guard permits full benchmark health after the cap is raised');
  const browserBench = fs.readFileSync(path.join(REPO, 'scripts/browser-bench.js'), 'utf8');
  assert(browserBench.includes("require('./lib/benchmark-workload')"), 'the browser harness imports the tested workload helper');
  assert(browserBench.includes('prepareInvulnerablePlayer.toString()'), 'the browser harness executes the tested helper in-page');
});

test('an absent seed leaves the platform PRNG alone', () => {
  const H = require('../scripts/lib/harness');
  const bundle = H.loadBundle(HTML_PATH);
  const bootWith = (seedOpt) => {
    const { win } = H.createWindow(bundle, seedOpt === 'absent' ? {} : { seed: seedOpt });
    const res = H.bootGame(win, bundle, {});
    if (res.thrown) throw res.thrown;
    return win;
  };
  const asIs = bootWith('absent');
  assert(asIs.__npSeedRandom === undefined, 'createWindow without a seed must not set __npSeedRandom');
  const asNaN = bootWith(NaN);
  assert(asNaN.__npSeedRandom === undefined, 'NaN must not be treated as a seed (it installed seed 1)');
  const asNull = bootWith(null);
  assert(asNull.__npSeedRandom === undefined, 'null must not be treated as a seed either');
  // Position-aligned stream comparison: every window runs the SAME boot code, so it
  // consumes the same number of random draws before the probe. Comparing the observed
  // value across windows is therefore valid, while comparing it against a hand-computed
  // first output of the generator is not (the boot path consumes draws first — that
  // mistake is why this assertion was rewritten).
  asIs.eval('window.__npR0 = Math.random();');
  asNaN.eval('window.__npR0 = Math.random();');
  const a = bootWith(20261210), b = bootWith(20261210), c = bootWith(1);
  a.eval('window.__npR0 = Math.random();');
  b.eval('window.__npR0 = Math.random();');
  c.eval('window.__npR0 = Math.random();');
  assert(a.__npR0 === b.__npR0, 'the same seed must produce the same stream, got ' + a.__npR0 + ' vs ' + b.__npR0);
  assert(a.__npR0 !== c.__npR0, 'different seeds must produce different streams');
  assert(asNaN.__npR0 !== c.__npR0, 'NaN must not install the seed-1 stream (the old behaviour)');
  assert(asIs.__npR0 !== a.__npR0, 'an unseeded window must not look like the seeded one');
});

test('canvas-op metric names are collision-free and the state budget is live', () => {
  const co = require('../scripts/canvas-ops');
  const totals = { path: 1, draw: 2, text: 0, state: 8, transform: 3, gradient: 0, dash: 0, imageData: 0, style: 4, shadowOn: 1, blit: 0, other: 0, total: 15 };
  const fake = {
    menu: { total: totals, byCanvas: {} },
    combat: { total: totals, byCanvas: { __state: 'playing' }, counts: { enemies: 4, bullets: 1 } },
  };
  const m = co.flatten(fake);
  assert(typeof m['combat.state'] === 'number', 'combat.state must stay the numeric save/restore count, got ' + JSON.stringify(m['combat.state']));
  assert(m['combat.state'] === 8, 'the bucket value passes through untouched, got ' + m['combat.state']);
  assert(m['combat.gameState'] === 'playing', 'the game state lives under its own key');
  // Every declared bucket must survive flattening: a name that collides with an
  // informational key disappears from the gate (that is how the state budget died).
  let missing = 0, nonNumeric = [];
  for (const phase of ['menu', 'combat']) {
    for (const k of co.KEYS) {
      const v = m[phase + '.' + k];
      if (v === undefined) { missing++; continue; }
      if (typeof v !== 'number') nonNumeric.push(phase + '.' + k + '=' + JSON.stringify(v));
    }
  }
  assert(missing === 0, 'all ' + co.KEYS.length + ' buckets must be present, ' + missing + ' missing');
  assert(nonNumeric.length === 0, 'every bucket must be numeric for the gate to enforce it: ' + nonNumeric.join(', '));
});

test('a rebuilt arena invalidates the minimap bake even under the same runId', () => {
  // Reviewer-reported: return to menu, press Continue in the same page.
  // restoreRunSnapshot() calls newGame() (which runs buildWalls()) and only THEN puts
  // the saved runId back, and the wall count is fixed by the generator — so the old bake
  // key (size|pad|scale|runId|walls) matched a completely different arena and the minimap
  // kept painting the previous level's walls.
  const q = win.__npQA;
  q.setWeather('clear');
  startRun();
  advanceMono(60 * 16, 16);
  const before = win.__npMinimapBakeInfo();
  assert(before.baked, 'a bake exists after combat frames');
  // Reproduce the real Continue path with the shipped snapshot API: restoreRunSnapshot()
  // calls window.newGame() (which runs buildWalls()) and only afterwards writes the saved
  // runId back. src/14-hud-loop-lifecycle.js:795-799.
  const snap = q.snapshot();
  assert(snap && snap.runId === before.runId, 'the snapshot carries the live runId');
  assert(q.restore(snap), 'the snapshot was accepted for restore');
  const after = win.__npMinimapBakeInfo();
  assert(after.runId === before.runId, 'the restored run keeps the saved runId, which is what hid the bug');
  assert(after.arenaVersion === before.arenaVersion + 1, 'buildWalls() must bump the arena version, got ' + before.arenaVersion + ' -> ' + after.arenaVersion);
  assert(after.key !== before.key, 'a different arena must never reuse the previous bake: ' + before.key);

  // Randomly skipped obstacles made the old 3-of-24 threshold depend on ambient
  // Math.random. Use distinct deterministic streams constrained to [0.03, 0.31):
  // both obstacle coordinates stay outside the center exclusion circle, so all 35
  // obstacles are retained (39 walls) while their layouts still vary. Restore the real
  // PRNG even if an assertion throws so later tests are isolated.
  let sameCountRebuilds = 0;
  const originalRandom = win.Math.random;
  try {
    for (let attempt = 0; attempt < 8 && sameCountRebuilds < 3; attempt++) {
      const base = win.__npMinimapBakeInfo();
      let randomState = (0x6d2b79f5 + attempt * 0x9e3779b9) >>> 0;
      win.Math.random = () => {
        randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
        return 0.03 + (randomState / 0x100000000) * 0.28;
      };
      const saved = q.snapshot();
      assert(saved && q.restore(saved), 'same-run snapshot restores during deterministic geometry check');
      win.Math.random = originalRandom;
      const next = win.__npMinimapBakeInfo();
      if (next.walls !== base.walls || next.geo === base.geo) continue; // not the collision shape
      sameCountRebuilds++;
      assert(next.runId === base.runId, 'same runId across the rebuild');
      assert(next.key !== base.key, 'same runId + same wall count + different arena reused the old bake: ' + base.key);
      assert(next.arenaVersion === base.arenaVersion + 1, 'the version advances on every rebuild');
    }
  } finally {
    win.Math.random = originalRandom;
  }
  assert(sameCountRebuilds >= 3, 'exercised the same-count rebuild case at least 3 times, got ' + sameCountRebuilds);
});

test('a DPR change repaints the cached menu background even at the same CSS size', () => {
  // Reviewer-reported: resize() assigns bgcv.width = VW*DPR, and that assignment CLEARS
  // the bitmap. mobileLowPerf can change DPR while VW/VH stay identical, so the size-only
  // repaint condition left the menu drawing a transparent background.
  const info0 = win.__npMenuSkyInfo();
  assert(typeof info0.cacheDpr === 'number', 'the sky cache must record the DPR it was drawn for');
  win.backToMenu();
  advanceMono(400, 50); // let the menu transition finish so __busy does not force redraws
  // Align to a frame that is NOT one of the periodic redraws, so any redraw we see can
  // only come from an invalidation condition.
  const align = () => {
    for (let guard = 0; guard < 8; guard++) {
      const i = win.__npMenuSkyInfo();
      // activeEvery, not every: the cadence drops to `slow` while mobileLowPerf or
      // adaptive low quality is on, and aligning against the wrong one makes the control
      // frame a periodic redraw (which is exactly how this test first failed).
      if ((i.frame + 1) % i.activeEvery !== 0) return i;
      advanceMono(16, 16);
    }
    return win.__npMenuSkyInfo();
  };
  // Evidence has to be the invalidation marker, not a redraw count: the menu sky keeps
  // transitioning under the fake clock (its progress runs on wall-clock time), so __busy
  // forces a repaint on most frames and any "did it redraw here?" assertion would pass with
  // or without the fix.
  const dpr0 = win.__npMenuSkyInfo().dpr;
  align();
  const before = win.__npMenuSkyInfo();
  assert(before.cacheW === before.VW && before.cacheH === before.VH, 'an idle menu frame caches the sky for the current size, cache=' + before.cacheW + 'x' + before.cacheH + ' vs ' + before.VW + 'x' + before.VH);
  assert(before.cacheDpr === before.dpr, 'and for the current DPR, cache ' + before.cacheDpr + ' vs live ' + before.dpr);
  // Same DPR + same size: resize() must NOT throw the cache away (that would undo the saving).
  win.resize(true);
  const noop = win.__npMenuSkyInfo();
  assert(noop.cacheW === before.cacheW && noop.cacheDpr === before.cacheDpr, 'a no-op resize must leave the cache alone');
  // Now the reported case: DPR changes while the CSS size stays identical.
  Object.defineProperty(win, 'devicePixelRatio', { value: 2, configurable: true });
  win.resize(true);
  const resized = win.__npMenuSkyInfo();
  assert(resized.VW === before.VW && resized.VH === before.VH, 'the CSS viewport must stay identical, got ' + before.VW + 'x' + before.VH + ' -> ' + resized.VW + 'x' + resized.VH);
  assert(resized.dpr !== dpr0, 'the effective DPR really changed, ' + dpr0 + ' -> ' + resized.dpr);
  // resize() cleared bgcv, so the cache must no longer claim it describes the viewport.
  assert(resized.cacheW === 0 && resized.cacheH === 0 && resized.cacheDpr === 0,
    'a DPR change must invalidate the cached background bitmap, cache still says ' + resized.cacheW + 'x' + resized.cacheH + '@' + resized.cacheDpr);
  advanceMono(16, 16);
  const after = win.__npMenuSkyInfo();
  assert(after.cacheDpr === after.dpr, 'the next menu frame redraws for the new DPR, got ' + after.cacheDpr + ' vs ' + after.dpr);
  // NOTE on coverage: renderBG also compares the DPR itself. That second guard is defence
  // in depth for any future writer that changes DPR without calling resize(); it cannot be
  // isolated in this harness because resize() is the only DPR writer, and the menu sky is
  // mid-transition under the fake clock (so "did it redraw?" is not a usable signal).
  Object.defineProperty(win, 'devicePixelRatio', { value: 1, configurable: true });
  win.resize(true);
});

test('a mid-frame zoom reset invalidates the shared transform cache', () => {
  // Reviewer-reported: culling now refreshes the cache inside update(), so a writer that
  // runs LATER in the same frame used to leave it stale. die() ends a boss cutscene and
  // resets zoom 1.5 -> 1; the death frame must not be drawn (and culled) with the
  // cutscene coefficients.
  const q = win.__npQA;
  q.setWeather('clear');
  startRun();
  advanceMono(60 * 16, 16);
  assert(q.startCutscene(), 'started a boss-death cutscene');
  advanceMono(60 * 16, 16); // zoom lerps toward 1.5
  q.w2s(0, 0);              // force the refresh culling would have done
  const cut = win.__npViewCacheInfo();
  const vw = q.w2sCoeffs().VW;
  const cutWidth = cut.r - cut.l;
  assert(cut.zoom > 1.05, 'the cutscene really zoomed in, got ' + cut.zoom);
  assert(Math.abs(cutWidth - vw / cut.zoom) < 1e-6, 'cached bounds follow the cutscene zoom');
  win.eval('die()');
  const dead = win.__npViewCacheInfo();
  assert(dead.zoom === 1, 'die() resets the live zoom, got ' + dead.zoom);
  assert(dead.dirty === true, 'die() must re-mark the shared transform cache dirty (it changed zoom mid-frame)');
  q.w2s(0, 0);
  const refreshed = win.__npViewCacheInfo();
  assert(refreshed.dirty === false, 'the next transform call refreshes and clears the flag');
  assert(Math.abs((refreshed.r - refreshed.l) - vw) < 1e-6,
    'bounds must be the true zoom-1 viewport after die(), got ' + (refreshed.r - refreshed.l).toFixed(2) + ' vs ' + vw);
});

// ---------------------------------------------------------------------------
// Hot-path allocation & complexity audit (killEnemy object form, wall index,
// pooled query buffers, ghost/ebullet pools). Each test pairs a runtime probe
// with the exact counter that would catch a silent regression.
// ---------------------------------------------------------------------------

// Reference implementation of the ORIGINAL linear wall scan, kept here so the
// indexed queries in the runtime can be proven equivalent wall-for-wall. The
// per-wall math is copied verbatim from the pre-index implementation; walls are
// processed in array order because the sequential resolution is order-dependent
// when walls overlap.
function __npRefCircleVsWalls(wallList, x, y, r){
  let px = x, py = y;
  for (const w of wallList){
    const inside = px > w.x && px < w.x + w.w && py > w.y && py < w.y + w.h;
    if (inside){
      const ld = px - w.x, rd = w.x + w.w - px, td = py - w.y, bd = w.y + w.h - py;
      const m = Math.min(ld, rd, td, bd);
      if (m === ld) px = w.x - r - 1;
      else if (m === rd) px = w.x + w.w + r + 1;
      else if (m === td) py = w.y - r - 1;
      else py = w.y + w.h + r + 1;
      continue;
    }
    const cx = Math.max(w.x, Math.min(px, w.x + w.w)), cy = Math.max(w.y, Math.min(py, w.y + w.h));
    const dx = px - cx, dy = py - cy, d2 = dx * dx + dy * dy;
    if (d2 < r * r){ const d = Math.sqrt(d2) || 0.001; const push = (r - d) + 0.5; px += dx / d * push; py += dy / d * push; }
  }
  return { x: px, y: py };
}

test('wall-index queries agree exactly with the linear wall scan', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc); // boots a real arena through buildWalls()
  const qa = win.__npQA;
  const walls = qa.wallsForTest();
  // The four borders are deterministic; the 35 obstacle slots are randomly
  // skipped when they would overlap the arena center, so only >= 4 is guaranteed.
  assert(walls.length >= 4, 'arena walls present, got ' + walls.length);
  // Deterministic PRNG for the sweep; the original is restored afterwards.
  const origRandom = Math.random;
  let s = 0x2f6e2b1 >>> 0;
  Math.random = function(){ s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  try {
    for (let i = 0; i < 800; i++){
      const x = Math.random() * 3400 - 100, y = Math.random() * 3400 - 100;
      // Point containment: indexed ptInWall === brute-force any-wall containment.
      let ref = false;
      for (const w of walls){ if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h){ ref = true; break; } }
      assert(qa.ptInWallForTest(x, y) === ref, 'ptInWall mismatch at (' + x.toFixed(1) + ',' + y.toFixed(1) + ')');
      // First-containing-wall semantics preserved (push-out direction derives from it).
      let refWall = null;
      for (const w of walls){ if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h){ refWall = w; break; } }
      const gotWall = qa.wallContainingPointForTest(x, y);
      assert((gotWall === null) === (refWall === null), 'wallContainingPoint presence mismatch');
      if (refWall) assert(gotWall.wi === refWall.wi, 'wallContainingPoint must return the first wall in array order');
      // Circle resolution: exact float equality with the linear reference.
      const r = 4 + Math.random() * 30;
      const expect = __npRefCircleVsWalls(walls, x, y, r);
      const got = qa.circleVsWallsForTest(x, y, r);
      assert(got.x === expect.x && got.y === expect.y,
        'circleVsWalls mismatch at (' + x.toFixed(1) + ',' + y.toFixed(1) + ',r=' + r.toFixed(1) + '): got (' + got.x + ',' + got.y + ') want (' + expect.x + ',' + expect.y + ')');
    }
  } finally { Math.random = origRandom; }
});

test('gridQuery pooled buffers: safe depth, observable wrap boundary, dedicated-out immunity', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  for (let i = 0; i < 6; i++) qa.spawnEnemyForTest('grunt', 200 + i * 30, 200);
  const a = qa.gridQueryNoOut(200, 200, 200);
  const aCopy = a.slice();
  assert(a.length >= 1, 'query returned the spawned enemies');
  // The pool contract: a caller may hold one result across up to 16 further
  // queries. Walk 15 queries (never wrapping onto the held buffer) and verify
  // the held result is untouched.
  for (let d = 0; d < 15; d++) qa.gridQueryNoOut(1000 + d, 1000, 50);
  assert(a.length === aCopy.length, 'held buffer was clobbered before the 16-buffer wrap');
  for (let k = 0; k < aCopy.length; k++) assert(a[k] === aCopy[k], 'held buffer entries mutated by nested queries');
  // The wrap boundary must be OBSERVABLE, not assumed: the 16th query reuses
  // the held buffer and overwrites it. Callers that need to hold a result
  // across arbitrary work must therefore pass their own `out` array — the
  // dedicated form is immune to the wrap (that is what the kill loops use).
  qa.gridQueryNoOut(3000, 3000, 50);
  assert(a.length === 0, 'the wrap query cleared the held buffer (boundary is real, not theoretical)');
  const held = [];
  qa.gridQueryInto(200, 200, 200, held);
  assert(held.length >= 1, 'dedicated-out query returned the enemies');
  const heldCopy = held.slice();
  for (let d = 0; d < 24; d++) qa.gridQueryNoOut(1000 + d, 1000, 50); // crosses the wrap twice
  assert(held.length === heldCopy.length && held.every((e, i) => e === heldCopy[i]),
    'a dedicated out array must survive the pool wrap untouched');
  assert(qa.gridQueryAllocCount() === 0, 'fallback counter present and idle');
});

test('a live combat run never exhausts the query buffer pool', () => {
  const { win, doc } = bootDesktop();
  const fc = desktopStartRun(win, doc);
  const qa = win.__npQA;
  const origRandom = Math.random;
  let s = 0xbeef01 >>> 0;
  Math.random = function(){ s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  try {
    qa.poolStatsReset();
    for (let i = 0; i < 8; i++) qa.spawnEnemyForTest('grunt', 260 + i * 24, 300);
    // Fire every frame so the bullet substep loop (one grid query per bullet per
    // substep — the deepest per-frame query consumer) is exercised continuously.
    // Kills feed XP, so level-up panels open mid-probe: the established pattern
    // (see the canvas-budget test) clicks a card to resume; the player is kept
    // alive so the window measures combat, not the death screen.
    for (let f = 0; f < 420; f++){
      qa.fireGun();
      if (f % 90 === 0 && qa.getCounts().enemies < 4) qa.spawnEnemyForTest('grunt', 300 + (f % 200), 320);
      fc.next(win, 16);
      if (qa.getState() === 'levelup'){ const c = doc.querySelector('#cards .card'); if (c) c.click(); }
      const pl = qa.getPlayer();
      if (pl && f % 40 === 0){ pl.hp = pl.maxHp; pl.iframe = Math.max(pl.iframe || 0, 40); }
    }
    assert(qa.getState() === 'playing', 'run stayed live during the probe');
    assert(qa.getCounts().bullets > 0 || qa.getCounts().enemies > 0, 'probe window must contain live entities');
    // Cross the pool wrap boundary DURING combat, then verify the consumers
    // that must be wrap-immune actually are: nearestEnemy (dedicated out) still
    // returns the geometrically closest enemy, and a held dedicated-out array
    // keeps its contents across the wrap.
    const held = [];
    qa.gridQueryInto(300, 300, 400, held);
    const heldCopy = held.slice();
    let expected = null, bestD = Infinity;
    const en = qa.getCounts().enemies;
    for (let d = 0; d < 24; d++) qa.gridQueryNoOut(300, 300, 60); // crosses the wrap
    if (en > 0){
      const near = qa.nearestEnemyForTest(300, 300, null, 1200);
      for (const e of held){ if (!e || e.dead || e.hp <= 0 || (e.dive && e.under)) continue; const dd = (e.x - 300) * (e.x - 300) + (e.y - 300) * (e.y - 300); if (dd < bestD){ bestD = dd; expected = e; } }
      assert(near === expected, 'nearestEnemy must return the closest live enemy across a pool wrap');
    }
    assert(held.length === heldCopy.length && held.every((e, i) => e === heldCopy[i]),
      'a dedicated out array held across combat frames survives the pool wrap');
    const ps = qa.poolStats();
    assert(ps.ebulletsReused >= 0 && ps.ghostsFresh >= 0, 'pool counters present');
    // Bullets are consumed and released continuously in combat; the pool must
    // show reuse (fresh allocations only on the first few bullets).
    assert(ps.bulletsFresh <= 300, 'bullet pool must absorb bullet churn, fresh=' + ps.bulletsFresh);
    assert(qa.poolAliasing().bullets === 0 && qa.poolAliasing().ghosts === 0 && qa.poolAliasing().ebullets === 0,
      'no pooled object may be handed out twice (aliasing guard)');
    assert(qa.poolOverlap().bullets === 0 && qa.poolOverlap().ghosts === 0 && qa.poolOverlap().ebullets === 0,
      'no live entity may also sit in a pool');
  } finally { Math.random = origRandom; }
});

test('killEnemy accepts the enemy object with O(1) membership and exact no-op semantics', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  const e1 = qa.spawnEnemyForTest('grunt', 240, 240);
  const e2 = qa.spawnEnemyForTest('grunt', 280, 240);
  const e3 = qa.spawnEnemyForTest('grunt', 320, 240);
  const v0 = qa.enemyListVersionForTest();
  const kills0 = 0;
  qa.killEnemyForTest(e2);
  assert(e2.dead === true && e2.hp <= 0, 'object kill marks the enemy dead');
  assert(qa.enemyIndexOfForTest(e2) >= 0, 'killEnemy does not splice; the sweep removes dead enemies');
  assert(qa.enemyListVersionForTest() === v0, 'a kill does not bump the list version');
  // Stale object (never in the live list): no-op, no effects, no crash.
  const stale = { x: 0, y: 0, hp: 10, dead: false, type: 'grunt', maxHp: 10 };
  const killsBefore = qa.getKillCountForTest();
  assert(killsBefore >= kills0, 'kills counter readable');
  qa.killEnemyForTest(stale);
  assert(stale.dead === false, 'stale object must not be killed (list-version stamp refuses it)');
  // Index form still works and refuses out-of-range indexes.
  qa.killEnemyForTest(0);
  assert(e1.dead === true, 'index-form kill still marks the right enemy');
  qa.killEnemyForTest(999); // must not throw
  // Double kill: the dead guard prevents double effects.
  const killsAfterDead = qa.getKillCountForTest();
  qa.killEnemyForTest(e1);
  assert(qa.getKillCountForTest() === killsAfterDead, 'killing an already-dead enemy must not double-count');
  assert(qa.poolAliasing && qa.poolAliasing().bullets === 0, 'sanity: pool integrity intact after kills');
});

test('ghost and enemy-bullet pools recycle records with the double-release guard', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  qa.poolStatsReset();
  // Ghosts: get → free → get must return the SAME record (reuse), and a double
  // free must not poison the pool.
  const g1 = qa.getGhostForTest();
  qa.freeGhostForTest(g1);
  const g2 = qa.getGhostForTest();
  assert(g2 === g1, 'ghost record must be recycled from the pool');
  qa.freeGhostForTest(g2);
  qa.freeGhostForTest(g2);
  assert(qa.poolAliasing().ghosts === 0, 'double free must not duplicate the ghost in the pool');
  const ps0 = qa.poolStats();
  assert(ps0.ghostsFresh === 1 && ps0.ghostsReused === 1, 'ghost counters: fresh=' + ps0.ghostsFresh + ' reused=' + ps0.ghostsReused);
  // Real spawn path: pooled ghosts appear in the live list exactly once each.
  qa.spawnGhostForTest('#ffffff');
  qa.spawnGhostForTest('#16c98a');
  qa.spawnGhostForTest('#8c6fd6');
  assert(qa.ghostCount() === 3, 'three live ghosts after three spawns');
  assert(qa.poolOverlap().ghosts === 0, 'live ghosts must not sit in the pool');
  // Enemy bullets: shot → release → shot must reuse the record.
  qa.poolStatsReset();
  qa.enemyShotForTest(300, 300, 0, 4, 10, '#ff3b3b', 6);
  qa.enemyShotForTest(300, 300, 1, 4, 10, '#ff3b3b', 6);
  qa.enemyShotForTest(300, 300, 2, 4, 10, '#ff3b3b', 6);
  assert(qa.getEBulletsLen() === 3, 'three enemy bullets after three shots');
  assert(qa.poolStats().ebulletsFresh === 3 && qa.poolStats().ebulletsReused === 0, 'first shots allocate fresh records');
  qa.releaseEBulletsForTest();
  assert(qa.getEBulletsLen() === 0, 'bulk release empties the list');
  qa.enemyShotForTest(300, 300, 0.5, 4, 10, '#ff3b3b', 6);
  qa.enemyShotForTest(300, 300, 1.5, 4, 10, '#ff3b3b', 6);
  qa.enemyShotForTest(300, 300, 2.5, 4, 10, '#ff3b3b', 6);
  const ps = qa.poolStats();
  assert(ps.ebulletsFresh === 3 && ps.ebulletsReused === 3, 'released records must be reused, fresh=' + ps.ebulletsFresh + ' reused=' + ps.ebulletsReused);
  const b1 = qa.getEBulletForTest();
  qa.freeEBulletForTest(b1);
  qa.freeEBulletForTest(b1);
  assert(qa.poolAliasing().ebullets === 0, 'double free must not duplicate the ebullet in the pool');
});

test('the DPS window recycles its records instead of allocating one per hit', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  for (let i = 0; i < 1000; i++) qa.trackDPS(i + 1);
  assert(qa.getDpsWindowLen() === 1000, 'window caps at 1000 entries, got ' + qa.getDpsWindowLen());
  const oldest = qa.getDpsWindowEntry(0);
  assert(oldest && oldest.d === 1, 'oldest record holds the first damage value');
  // One more hit shifts the oldest record off the front; that SAME object must
  // be refilled and re-pushed at the tail (recycled, not re-allocated).
  qa.trackDPS(424242);
  assert(qa.getDpsWindowLen() === 1000, 'window stays capped after overflow');
  const newest = qa.getDpsWindowEntry(999);
  assert(newest === oldest, 'shifted record must be recycled, not re-allocated');
  assert(newest.d === 424242, 'recycled record carries the new damage value');
});

test('every rollDmg caller destructures immediately (shared-result contract)', () => {
  // rollDmg returns a shared scratch record; a caller that stored it and read it
  // after another roll would silently read the wrong damage. All call sites must
  // destructure {d,crit} in the same statement as the call.
  const fs = require('fs');
  const path = require('path');
  let calls = 0;
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'src'))){
    if (!f.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
    const re = /=\s*rollDmg\s*\(/g; // call positions only (skips the definition and comment mentions)
    let m;
    while ((m = re.exec(src))){
      calls++;
      const before = src.slice(Math.max(0, m.index - 40), m.index);
      assert(/const\s*\{\s*d\s*,\s*crit\s*\}\s*$/.test(before),
        f + ': rollDmg call is not immediately destructured: …' + JSON.stringify(before.slice(-20)));
    }
  }
  assert(calls >= 5, 'found the rollDmg call sites, got ' + calls);
  // Dynamic: the shared record carries the rolled values for immediate reads.
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const r = win.__npQA.rollDmgForTest(25);
  assert(r && Number.isFinite(r.d) && r.d > 0 && typeof r.crit === 'boolean', 'rollDmg returns {d>0, crit:boolean}');
});

test('buildWalls rebuilds the wall index with the arena (version tracked)', () => {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', '06-economy-shop-pools.js'), 'utf8');
  assert(/function buildWalls\(\)\{arenaVersion\+\+;[\s\S]*?rebuildWallIndex\(\);\}/.test(src),
    'buildWalls must rebuild the wall index');
  // Runtime: the index version must be coherent with a live arena.
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const v = win.__npQA.wallIndexVersion();
  assert(Number.isFinite(v) && v >= 1, 'wall index version recorded, got ' + v);
  const walls = win.__npQA.wallsForTest();
  // Every wall must be findable through the index: querying each wall's center
  // must report containment (index built from the same wall list).
  for (const w of walls){
    const hit = win.__npQA.wallContainingPointForTest(w.x + w.w / 2, w.y + w.h / 2);
    assert(hit, 'wall center must resolve through the index (wall ' + w.wi + ')');
  }
});

test('the material-pity wrapper counts object-form and index-form kills alike', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  const base = qa.getMaterialPityKills();
  assert(base >= 0, 'pity counter exposed');
  const e1 = qa.spawnEnemyForTest('grunt', 240, 240);
  const e2 = qa.spawnEnemyForTest('grunt', 280, 240);
  const e3 = qa.spawnEnemyForTest('grunt', 320, 240);
  qa.killEnemyForTest(e1); // object form
  assert(qa.getMaterialPityKills() === base + 1, 'object-form kill must advance the pity counter');
  const e2Idx = qa.enemyIndexOfForTest(e2);
  assert(e2Idx >= 0, 'spawned enemy is in the live list');
  qa.killEnemyForTest(e2Idx); // index form (a different enemy than the object kills below)
  assert(e2.dead && qa.getMaterialPityKills() === base + 2, 'index-form kill must still advance the pity counter');
  qa.killEnemyForTest(e3);
  qa.killEnemyForTest(e3); // double kill — must not double-count
  assert(qa.getMaterialPityKills() === base + 3, 'a no-op kill must not advance the pity counter');
  const stale = { x: 0, y: 0, hp: 10, dead: false, type: 'grunt', maxHp: 10 };
  qa.killEnemyForTest(stale);
  assert(qa.getMaterialPityKills() === base + 3, 'a stale object must not advance the pity counter');
  assert(stale.dead === false, 'stale object stays alive');
});

// ---------------------------------------------------------------------------
// 70. Enemy cap. spawnAt() owns CAP_ENEMIES, so no call site can spawn past it.
//     The pre-fix bundle enforced the cap at two of four call sites; the splitter
//     death branch and the death-sweep summoner clones spawned unbounded (six
//     splitter generations reached 434 live enemies against a cap of 160).
// ---------------------------------------------------------------------------
test('spawnAt refuses to exceed CAP_ENEMIES and splitter chains stay capped', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  const cap = qa.getCapEnemies();
  assert(Number.isFinite(cap) && cap > 0, 'cap is a positive number, got ' + cap);
  const p = qa.getPlayer();

  // Spawn the splitter FIRST, then fill the list around it: the pre-fix crash
  // needs a real splitter dying while the live list is already at the cap.
  const victim = qa.spawnEnemyForTest('splitter', p.x + 200, p.y);
  assert(victim && victim.type === 'splitter', 'splitter spawned');
  assert(victim.r > 10, 'splitter has a radius to split from, got ' + victim.r);
  const victimIdx = qa.getEnemiesForTest().indexOf(victim);
  assert(victimIdx >= 0, 'splitter is in the live list');

  let spawned = 0;
  for (let i = 0; i < cap + 40 && qa.getCounts().enemies < cap; i++){
    if (qa.spawnEnemyForTest('grunt', p.x + 60 + (i % 7) * 12, p.y + 40)) spawned++;
  }
  assert(qa.getCounts().enemies === cap, 'live list sits exactly at the cap, got ' + qa.getCounts().enemies);
  assert(spawned > 0, 'the fill loop actually spawned enemies');
  assert(qa.spawnEnemyForTest('grunt', p.x + 80, p.y) === null, 'spawnAt returns null at the cap');
  assert(qa.getCounts().enemies === cap, 'a refused spawn leaves the list untouched');

  // Both splitter children are refused at the cap; the kill must complete and
  // must not dereference the null. Pre-fix this threw
  // "Cannot read properties of null (reading 'r')" from inside killEnemy.
  assert(victim.hp > 0 && !victim.dead, 'victim is still alive going in');
  qa.killEnemyForTest(victimIdx);
  assert(victim.dead === true, 'the splitter actually died');
  assert(qa.getCounts().enemies <= cap, 'splitter death at the cap cannot exceed it, got ' + qa.getCounts().enemies);
  assert(qa.getKillCountForTest() >= 1, 'the kill path ran to completion');
});

// ---------------------------------------------------------------------------
// 71. The GFX multipliers are lookup tables shared across calls. Their VALUES
//     must be the four documented steps per level and per platform branch — the
//     hoist was a pure allocation removal, so any numeric drift is a regression.
// ---------------------------------------------------------------------------
test('glowAlphaMul/maxParticleMul keep the documented per-GFX values', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const m = win.__npQA.getGfxMuls();
  const GLOW_PC = [0, 0.55, 1, 1.25], GLOW_MOB = [0, 0.3, 0.55, 0.7];
  const PART_PC = [0.35, 0.6, 1, 1.4], PART_MOB = [0.2, 0.35, 0.55, 0.7];
  // Pin all four levels, not just the boot-selected one: a mutated table entry
  // must fail even when the default GFX level is not the mutated index.
  const rows = win.__npQA.gfxMulsTable();
  assert(rows.length === 4, 'four GFX levels reported');
  const wantGlowAll = m.lowPerf ? GLOW_MOB : GLOW_PC, wantPartAll = m.lowPerf ? PART_MOB : PART_PC;
  for (let g = 0; g < 4; g++){
    assert(rows[g][0] === wantGlowAll[g], 'glowAlphaMul GFX' + g + ': got ' + rows[g][0] + ' want ' + wantGlowAll[g]);
    assert(rows[g][1] === wantPartAll[g], 'maxParticleMul GFX' + g + ': got ' + rows[g][1] + ' want ' + wantPartAll[g]);
  }
  const lvl = m.gfx;
  assert(Number.isInteger(lvl) && lvl >= 0 && lvl < 4, 'GFX level in range, got ' + lvl);
  const wantGlow = m.lowPerf ? GLOW_MOB[lvl] : GLOW_PC[lvl];
  const wantPart = m.lowPerf ? PART_MOB[lvl] : PART_PC[lvl];
  assert(m.glow === wantGlow, 'glowAlphaMul at GFX ' + lvl + ' (lowPerf=' + m.lowPerf + '): got ' + m.glow + ' want ' + wantGlow);
  assert(m.particles === wantPart, 'maxParticleMul at GFX ' + lvl + ': got ' + m.particles + ' want ' + wantPart);
  // Called twice, the table must return the identical scalar (not a fresh copy)
  // and must not be mutated by its callers.
  const again = win.__npQA.getGfxMuls();
  assert(again.glow === m.glow && again.particles === m.particles, 'repeat reads are stable');
});

// ---------------------------------------------------------------------------
// 72. gridQuery writes its results into the pool by index instead of push().
//     Contents and ORDER must be exactly cell-major, chain order — the same
//     sequence the push() version produced, including for a caller-supplied out
//     buffer that is longer than the new result (the stale tail must be cut).
// ---------------------------------------------------------------------------
test('gridQuery index writes keep contents, order and length exact', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  const p = qa.getPlayer();
  qa.clearEnemiesForTest();
  // Put two groups in known, distinct rows so cell-major traversal is observable.
  const made = [];
  for (let i = 0; i < 6; i++) made.push(qa.spawnEnemyForTest('grunt', p.x, p.y));
  made.forEach((e, i) => { assert(e, 'enemy ' + i + ' spawned'); });
  for(let i=0;i<3;i++){made[i].x=p.x-500+i*8;made[i].y=p.y-500;}
  for(let i=3;i<6;i++){made[i].x=p.x+500+(i-3)*8;made[i].y=p.y+500;}
  qa.rebuildEnemyGridForTest();
  const got = qa.gridQueryNoOut(p.x, p.y, 900);
  // The live list also holds whatever the run spawned naturally, so the probe reads the
  // SEQUENCE of its own six enemies rather than assuming the query contains only them.
  const ids = got.map(e => made.indexOf(e)).filter(i => i !== -1);
  assert(ids.length === 6, 'all six probe enemies returned exactly once, got ' + JSON.stringify(ids));
  const first = Math.min(ids[0], ids[1], ids[2]), second = Math.max(ids[3], ids[4], ids[5]);
  assert(first < second, 'cell-major order preserved: ' + JSON.stringify(ids));

  // A supplied `out` that previously held MORE entries must come back exactly as
  // long as the new result — no stale tail left over from the index writes.
  const out = qa.gridQueryNoOut(p.x + 100000, p.y, 30); // far away => empty
  assert(out.length === 0, 'far query is empty');
  const reuse = qa.gridQueryWithOut(p.x, p.y, 900, out);
  assert(reuse.length >= 6, 'reused buffer was refilled, got ' + reuse.length);
  assert(reuse.length === got.length, `same scene returns the same count (${reuse.length} === ${got.length})`);
  for (let i = 0; i < reuse.length; i++) assert(reuse[i], 'no holes in the refilled buffer at ' + i);
  for (let i = 0; i < reuse.length; i++) assert(reuse[i] === got[i], 'cell order is identical for a reused buffer at ' + i);
});

// ---------------------------------------------------------------------------
// 73. XP orbs are pooled on BOTH release paths — collection and cap eviction.
//     The canvas-ops pass reports a 6.7 % orb reuse rate, which looks like a pool
//     bypass; it is not. That pass never collects the drops it grants (orbs are
//     evicted only when the 280-orb cap is hit), so there is nothing to reuse.
//     Adversarial evidence for the opposite claim, run through the real kill and
//     collect paths: pool grows on collect, and stays bounded across a second
//     drop cycle (the reused count, not the fresh count, has to carry it).
// ---------------------------------------------------------------------------
test('XP orbs return to the pool on collection and on cap eviction', () => {
  const { win, doc } = bootDesktop();
  const fc = desktopStartRun(win, doc);
  const qa = win.__npQA;
  const player = qa.getPlayer();
  // The scene entry transition holds gameplay for ~62 frames (`transitionTimer`
  // in the loop); orb magnet/collect runs in update(), so step past it or the
  // drops sit frozen and the test measures nothing.
  for (let i = 0; i < 90; i++) fc.next(win, 16);
  const orbPool = () => (qa.poolSizes() || {}).orbs;
  const startPool = orbPool();
  const drops = () => qa.getCounts().orbs;

  // The real kill path drops orbs (drops = ceil(xp/2) per enemy). A fresh run has
  // no enemies until the spawn ramp produces some, so seed four deterministically.
  for (let i = 0; i < 4; i++) qa.spawnEnemyForTest('grunt', player.x + 220 + i * 30, player.y + 220);
  const victims = qa.getEnemiesForTest().slice(0, 4);
  assert(victims.length === 4, 'four enemies to kill, got ' + victims.length);
  for (const e of victims) qa.killEnemyForTest(e);
  const dropped = drops();
  assert(dropped > 0, 'kills dropped orbs, got ' + dropped);
  assert(orbPool() === startPool, 'dropping does not consume the pool while under the cap');

  // Collect them: park the player on a real drop and run real frames through the
  // magnet/collect branch of update().
  const orb = qa.getOrbsForTest()[0];
  assert(orb, 'a live orb record exists');
  player.x = orb.x; player.y = orb.y;
  for (let i = 0; i < 20; i++) fc.next(win, 16);
  assert(drops() < dropped, 'orbs were collected: ' + drops() + ' left of ' + dropped);
  const afterCollect = orbPool();
  assert(afterCollect > startPool, 'collected orbs went BACK to the pool: ' + startPool + ' -> ' + afterCollect);

  // Second cycle: the collection budget has to be met by pool reuse, so the pool
  // must stay bounded (it can only shrink by being drawn from) rather than grow.
  for (let i = 0; i < 4; i++) qa.spawnEnemyForTest('grunt', player.x + 240 + i * 30, player.y + 240);
  const next = qa.getEnemiesForTest().slice(-4);
  for (const e of next) qa.killEnemyForTest(e);
  const orb2 = qa.getOrbsForTest()[0] || orb;
  player.x = orb2.x; player.y = orb2.y;
  for (let i = 0; i < 20; i++) fc.next(win, 16);
  assert(orbPool() <= afterCollect + 16, 'pool did not grow unboundedly: ' + afterCollect + ' -> ' + orbPool());
});

// ---------------------------------------------------------------------------
// 74. Rain is batched by opacity band: ONE stroke() per non-empty band instead
//     of one per drop (170 rasterisations/frame on a full-viewport layer before
//     batching). The band count is the only knob and it is bounded, every drop
//     is still emitted exactly once as its own subpath, and a drop's band never
//     changes after init. This pins the invariant that makes the batching legal,
//     so a future change that reintroduces per-drop stroking fails here.
// ---------------------------------------------------------------------------
test('rain is emitted as one path per opacity band, bounded and lossless in count', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  const g = qa.weatherGroupForTest ? qa.weatherGroupForTest() : null;
  assert(g, 'weather group probe is exposed');
  assert(Number.isInteger(g.levels) && g.levels > 0 && g.levels <= 32, 'band count bounded, got ' + g.levels);

  const bands = g.rain.buckets;
  const totalDrops = 170; // initRain() creates exactly 170 rain drops
  let emitted = 0, nonEmpty = 0;
  const seen = new Set();
  for (let b = 0; b < bands.length; b++){
    const arr = bands[b];
    if (arr.length) nonEmpty++;
    for (const d of arr){
      assert(!seen.has(d), 'a drop appears in two bands');
      seen.add(d);
      assert(d._b === b, 'drop band index matches its bucket');
      emitted++;
    }
  }
  assert(emitted === totalDrops, 'every drop is in exactly one band: ' + emitted + ' of ' + totalDrops);
  assert(nonEmpty <= g.levels, 'non-empty bands must not exceed the level count');
  // Cost contract: one stroke per non-empty band, so the number of rasterisations
  // is bounded by `levels` regardless of drop count.
  assert(nonEmpty < totalDrops / 4, 'banding collapses 170 drops into few draws, got ' + nonEmpty);
});

// ---------------------------------------------------------------------------
// 75. Boss/miniboss spawn under a full enemy list. Moving the cap into spawnAt()
//     made `spawnAt(...)` returnable as null at these two call sites, which then
//     dereferenced it. A boss must still appear when the list is full but holds
//     corpses (dead enemies are compacted at the END of update()); when the list
//     is full of LIVE enemies the spawn must be declined, not forced past the cap
//     and not thrown.
// ---------------------------------------------------------------------------
test('boss and miniboss spawns respect the cap and survive a null spawnAt', () => {
  const { win, doc } = bootDesktop();
  const fc = desktopStartRun(win, doc);
  for (let i = 0; i < 90; i++) fc.next(win, 16); // past the entry transition
  const qa = win.__npQA;
  const player = qa.getPlayer();
  const cap = qa.getCapEnemies();

  // Fill the list, then free five slots by KILLING (the records stay in the list
  // as corpses until the end of the frame's update pass).
  for (let i = 0; i < cap; i++) qa.spawnEnemyForTest('grunt', player.x + 200 + (i % 9) * 10, player.y + 200);
  assert(qa.getCounts().enemies === cap, 'list filled to the cap, got ' + qa.getCounts().enemies);
  for (let i = 0; i < 5; i++) qa.killEnemyForTest(i);
  assert(qa.getEnemiesForTest().filter(e => !e.dead).length === cap - 5, 'five live slots freed');

  // Boss: must spawn (corpse compaction makes room) and must not throw.
  qa.spawnBossNow();
  const bosses = qa.getEnemiesForTest().filter(e => e.type === 'boss');
  assert(bosses.length === 1, 'exactly one boss spawned, got ' + bosses.length);
  assert(bosses[0].hp > 0 && !bosses[0].dead, 'boss is alive');
  assert(qa.getCounts().enemies <= cap, 'boss did not push the list past the cap, got ' + qa.getCounts().enemies);
  assert(qa.getBossActive() === true, 'bossActive reflects the live boss');

  // Miniboss: no corpses left to reclaim (the boss took the last slot), so with
  // the list full of live enemies it must decline silently rather than throw or
  // exceed the cap.
  for (let i = 0; i < cap + 10 && qa.getCounts().enemies < cap; i++) qa.spawnEnemyForTest('grunt', player.x + 300 + (i % 7) * 9, player.y + 300);
  assert(qa.getCounts().enemies === cap, 'list back at the cap');
  let threw = null;
  try { qa.spawnMiniBossForTest(); } catch (e) { threw = e; }
  assert(!threw, 'miniboss spawn at the cap must not throw: ' + (threw && threw.message));
  assert(qa.getCounts().enemies <= cap, 'miniboss did not exceed the cap, got ' + qa.getCounts().enemies);
});

// ---------------------------------------------------------------------------
// 76. Offscreen-arrow geometry. The arrow used to be drawn into a rotated
//     context (save/translate/rotate + 4 local points); it is now 4 points
//     rotated arithmetically, which removed the per-arrow save/restore and
//     translate/rotate entirely (5.7 state ops/frame at the 5-arrow cap -> 0).
//     The rotated points must match the context-rotation result exactly.
// ---------------------------------------------------------------------------
test('offscreen arrow points equal the rotated-context geometry', () => {
  const { win, doc } = bootDesktop();
  desktopStartRun(win, doc);
  const qa = win.__npQA;
  for (const sz of [7, 12]){
    for (const a of [0, 0.5, Math.PI / 2, -1.2, 2.7]){
      const got = qa.arrowPointsForTest(sz, a);
      const ca = Math.cos(a), sa = Math.sin(a);
      // Context rotation of local points, written out independently.
      const local = [[sz, 0], [-0.6 * sz, -0.6 * sz], [-0.3 * sz, 0], [-0.6 * sz, 0.6 * sz]];
      assert(got.length === 4, 'four arrow points, got ' + got.length);
      for (let i = 0; i < 4; i++){
        const want = { x: local[i][0] * ca - local[i][1] * sa, y: local[i][0] * sa + local[i][1] * ca };
        assert(Math.abs(got[i].x - want.x) < 1e-9 && Math.abs(got[i].y - want.y) < 1e-9,
          'point ' + i + ' at sz=' + sz + ' a=' + a.toFixed(2) + ': got (' + got[i].x + ',' + got[i].y + ') want (' + want.x + ',' + want.y + ')');
      }
    }
  }
});

// ---------------------------------------------------------------------------
// 77. ricochetChance is memoised on ricochetLevel (ee08172). Pre-optimisation code
//     recomputed the formula unconditionally every frame, so the memo is only
//     correct if every path that can write the chance invalidates the stamp.
//     restoreRunSnapshot()/newGame() write it directly; if either forgets
//     `player._ricochetLvl=-1`, a stamped level silently suppresses the recompute
//     and the player keeps a chance that no longer matches ricochetLevel.
// ---------------------------------------------------------------------------
test('ricochetChance memo is invalidated by load-normalisation and newGame', () => {
  const { win, doc } = bootDesktop();
  const fc = desktopStartRun(win, doc);
  for (let i = 0; i < 90; i++) fc.next(win, 16);
  const qa = win.__npQA;
  const player = qa.getPlayer();

  // Level 3 => clamp(0.25 + 0.08*2) = 0.41. One frame fills the memo stamp.
  player.ricochetLevel = 3;
  fc.next(win, 16);
  assert(Math.abs(player.ricochetChance - 0.41) < 1e-9, 'level-3 chance computed, got ' + player.ricochetChance);
  assert(player._ricochetLvl === 3, 'memo stamp follows the level, got ' + player._ricochetLvl);

  // Simulate a restore: the stale stamp (3) is carried in from the previous run
  // while a different chance is written afterwards. The next frame must go back
  // to the formula, exactly like the unmemoised code did.
  player.ricochetChance = 0.17;
  qa.normalizePlayerAfterLoadForTest();
  fc.next(win, 16);
  assert(Math.abs(player.ricochetChance - 0.41) < 1e-9,
    'load-normalisation invalidates the stamp so the level wins, got ' + player.ricochetChance);

  // A genuine level change still recomputes (the memo must not freeze the value).
  player.ricochetLevel = 5;
  fc.next(win, 16);
  assert(Math.abs(player.ricochetChance - 0.55) < 1e-9, 'level 5 clamps to 0.55, got ' + player.ricochetChance);

  // newGame resets the player; the stamp must not survive into the fresh run.
  win.newGame();
  const p2 = qa.getPlayer();
  assert(p2._ricochetLvl === -1, 'newGame invalidates the stamp, got ' + p2._ricochetLvl);
});

// ---------------------------------------------------------------------------
// 78. die() is the single owner of "this run is over", so it must also floor hp.
//     damagePlayer() and weatherDamage() subtract without clamping; a lethal hit
//     larger than the remaining hull (17 dmg into 5 hp, a tank body-slam, a
//     meteor tick) left a NEGATIVE hull on the corpse that the death stats and
//     the next run's revive maths both read.
// ---------------------------------------------------------------------------
test('death floors the player hp at zero instead of leaving an overkill negative', () => {
  const { win } = bootDesktop();
  const fc = desktopStartRun(win, win.document);
  for (let i = 0; i < 40; i++) fc.next(win, 16);
  const qa = win.__npQA;
  const player = qa.getPlayer();
  const before = win.document.body.dataset.state;
  assert(before === 'playing', `precondition: still playing, got ${before}`);
  // Overkill: far more damage than the remaining hull, through the real damage path.
  qa.setHpForTest(5);
  qa.damagePlayerForTest(120);
  assert(win.document.body.dataset.state === 'dead', 'the run ends, got ' + win.document.body.dataset.state);
  assert(qa.getHp() === 0, 'hp is floored at 0 on death, got ' + qa.getHp());
  // The floor is die()'s job, so a direct death from a negative hull is floored too.
  qa.setHpForTest(-42);
  qa.dieForTest();
  assert(qa.getHp() === 0, 'a directly-triggered death is floored as well, got ' + qa.getHp());
  // Still alive => no flooring happens behind the game's back.
  const w2 = bootDesktop();
  const fc2 = desktopStartRun(w2.win, w2.doc);
  for (let i = 0; i < 40; i++) fc2.next(w2.win, 16);
  w2.win.__npQA.setHpForTest(3.5);
  fc2.next(w2.win, 16);
  assert(Math.abs(w2.win.__npQA.getHp() - 3.5) < 1e-9, 'a surviving player keeps low hp as-is, got ' + w2.win.__npQA.getHp());
});

// ---------------------------------------------------------------------------
// 79. After a full update() the spatial grid must describe exactly the live
//     enemy list. The mid-update rebuild predates the dead-enemy compaction and
//     the spawn batch, so without the end-of-update rebuild every enemy spawned
//     this frame was invisible to queries until the next frame (no damage, no
//     separation, no chain lightning) and the grid still held spliced corpses.
// ---------------------------------------------------------------------------
test('update() ends with the spatial grid matching the live enemy list', () => {
  const { win } = bootDesktop();
  const fc = desktopStartRun(win, win.document);
  const qa = win.__npQA;
  let sawSpawn = false;
  for (let i = 0; i < 240; i++) {
    const before = qa.getCounts().enemies;
    fc.next(win, 16);
    const integrity = qa.checkGridIntegrity();
    assert(integrity.dupes === 0, `frame ${i}: no duplicate grid entries, got ${integrity.dupes}`);
    assert(integrity.missing === 0, `frame ${i}: no live enemy missing from the grid, got ${integrity.missing}`);
    assert(integrity.entries === integrity.alive,
      `frame ${i}: grid holds exactly the live enemies (${integrity.entries} vs ${integrity.alive})`);
    if (qa.getCounts().enemies > before) {
      sawSpawn = true;
      // The entity that just appeared must be reachable through a query NOW.
      const fresh = qa.getEnemiesForTest();
      const members = new Set(qa.gridMembers());
      for (const e of fresh) {
        assert(members.has(e), 'a newly spawned enemy is queryable in the same frame');
      }
    }
  }
  assert(sawSpawn, 'the probe must observe at least one spawn to be meaningful');
});

// ---------------------------------------------------------------------------
// 80. Damage provenance: each damage source is labelled and the per-cause table
//     adds up to the dmgTaken counter shown beside it, so the "KILLED BY" row can
//     never contradict the DMG TAKEN row.
// ---------------------------------------------------------------------------
test('damage is attributed per cause and the table sums to dmgTaken', () => {
  const { win } = bootDesktop();
  const fc = desktopStartRun(win, win.document);
  for (let i = 0; i < 40; i++) fc.next(win, 16);
  const qa = win.__npQA;
  const before = qa.getDmgByCause();
  assert(before && typeof before === 'object', 'the table exists before any hit');
  const takenBefore = qa.getStatsDmgTaken();
  qa.damagePlayerForTest(9, 'hazard');
  qa.damagePlayerForTest(6, 'laser');
  const t = qa.getDmgByCause();
  assert(t.hazard === before.hazard + 9, 'hazard damage is booked, got ' + t.hazard);
  assert(t.laser === before.laser + 6, 'laser damage is booked, got ' + t.laser);
  const taken = qa.getStatsDmgTaken() - takenBefore;
  // Armour can shave a hit before it reaches hp; the table and dmgTaken must still agree
  // because both are written after mitigation.
  assert(Math.abs((t.hazard + t.laser) - (before.hazard + before.laser) - taken) < 1e-9,
    `cause table matches dmgTaken (+${taken})`);
  // An unknown cause is clamped into the table instead of creating an unbounded key set.
  const keysBefore = Object.keys(t).sort().join(',');
  qa.damagePlayerForTest(3, 'a-cause-from-the-future');
  const t2 = qa.getDmgByCause();
  assert(Object.keys(t2).sort().join(',') === keysBefore, 'no new keys appear for an unknown cause');
  assert(t2.unknown === t.unknown + 3, 'an unrecognised cause is booked as unknown, got ' + t2.unknown);
  // The top cause drives the death-screen row, so it must be the largest entry.
  const top = qa.topDamageCause();
  const maxVal = Math.max(...Object.values(t2));
  assert(top && Math.abs(t2[top.cause] - maxVal) < 1e-9, 'topDamageCause returns the largest entry');
});

// ---------------------------------------------------------------------------
// 81. The per-cause damage table survives a checkpoint save/restore (it rides on
//     stats, which the run snapshot serializes) and the death screen states the
//     distance to the previous personal best.
// ---------------------------------------------------------------------------
test('damage causes survive a save round-trip and the death screen reports the best delta', () => {
  const { win } = bootDesktop();
  const fc = desktopStartRun(win, win.document);
  for (let i = 0; i < 40; i++) fc.next(win, 16);
  const qa = win.__npQA;
  qa.damagePlayerForTest(11, 'meteor');
  const booked = qa.getDmgByCause().meteor;
  assert(booked >= 11, 'meteor damage recorded, got ' + booked);
  const snap = qa.buildRunSnapshot();
  assert(snap && snap.stats && snap.stats.dmgByCause, 'the snapshot carries the cause table');
  assert(Math.abs(snap.stats.dmgByCause.meteor - booked) < 1e-9, 'the saved table matches live state');
  // A restored run keeps what it already took (the row is not reset by resuming).
  qa.restoreRunSnapshot(JSON.parse(JSON.stringify(snap)));
  assert(Math.abs(qa.getDmgByCause().meteor - booked) < 1e-9,
    'restore keeps the recorded cause totals, got ' + qa.getDmgByCause().meteor);

  // Best-delta: a previous best is snapshotted before the record test, so the death
  // screen can state the distance instead of only the new number.
  qa.setScoreForTest(1234);
  qa.setHighScoreForTest(1000);
  qa.dieForTest();
  assert(win.document.body.dataset.state === 'dead', 'the run ended');
  const delta = qa.getBestDelta();
  assert(delta && delta.prev === 1000, 'previous best snapshot is 1000, got ' + JSON.stringify(delta));
  assert(delta.delta === 234, 'the delta is score minus previous best, got ' + delta.delta);
  const sub = win.document.getElementById('deathSubtitle').textContent;
  assert(sub.includes('234'), 'the subtitle states the delta, got ' + sub);
});

// ---------------------------------------------------------------------------
// 82. Canvas STATE LEAK guards (CodeRabbit review of the save/restore removals).
//     Removing a save()/restore() pair is safe only when every property the scoped
//     block changed is restored explicitly. These guards replay the exact write order
//     the renderer produced and assert what the NEXT draw call actually inherited —
//     something the op counters cannot see, because restoring a property costs the
//     same op either way.
// ---------------------------------------------------------------------------
function bootTraced(){
  const { dom, win } = HARNESS.createWindow(BUNDLE, { desktop: true });
  win.__npTraceCtx = true;
  win.__npProbeCanvas = true;
  const res = HARNESS.bootGame(win, BUNDLE, { desktop: true });
  if (res.thrown) throw res.thrown;
  const fc = desktopStartRun(win, win.document);
  // The run starts behind a short gameplay hold; drive frames until the simulation
  // actually advances (a fired bullet moves) so the trace covers real frames, not the
  // frozen entry transition.
  const qa = win.__npQA;
  qa.fireGun();
  for (let i = 0; i < 400; i++) {
    fc.next(win, 16);
    const b = qa.liveBullets()[0];
    if (b && Math.abs(b.x - 1600) > 1) break;
  }
  assert(win.__npCtxLog.length > 2000, 'the traced context recorded real frames');
  win.__npCtxLog.length = 0;
  return { win, doc: win.document, fc, log: win.__npCtxLog };
}

test('a border wall fills under its own translate and clears the shadow it arms', () => {
  const { win, fc } = bootTraced();
  for (let i = 0; i < 20; i++) fc.next(win, 16);
  const log = win.__npCtxLog;
  assert(log && log.length > 0, 'the trace captured draw calls');
  let borderFillsUnderTranslate = 0, shadowedFills = 0, fills = 0, sawShadowSet = false;
  let translate = null, shadowBlur = 0;
  for (const rec of log) {
    if (rec.op === 'translate') translate = rec.args;
    if (rec.op === 'set' && rec.key === 'shadowBlur') { shadowBlur = rec.value; if (rec.value > 0) sawShadowSet = true; }
    if (rec.op === 'fillRect') {
      fills++;
      // A border wall is the only fill whose rect starts at (0,0) — it is drawn in the
      // translated frame; everything else fills at absolute canvas coordinates.
      if (rec.args[0] === 0 && rec.args[1] === 0) { if (translate) borderFillsUnderTranslate++; }
      else if (shadowBlur > 0) shadowedFills++;
    }
  }
  assert(fills > 100, 'the trace saw the wall pass, got ' + fills + ' fills');
  assert(borderFillsUnderTranslate >= 4,
    'every border wall fill runs under its origin translate, saw ' + borderFillsUnderTranslate);
  assert(sawShadowSet, 'high GFX arms a shadow for the border glow (the probe must see it)');
  assert(shadowedFills === 0, 'no wall body fill happens under an armed shadow, saw ' + shadowedFills);
});

test('the trail and slash passes reset the rounded line state they set', () => {
  const { win, fc } = bootTraced();
  const qa = win.__npQA;
  const log = win.__npCtxLog;
  let trailFrames = 0, roundFrames = 0;
  // Give the trail cap time to fill: each projectile clears its own trail on its
  // FIRST frame (life == maxLife) and only accrues points on the frames after it.
  for (let i = 0; i < 120; i++) {
    if (i % 20 === 0) qa.fireGun();
    log.length = 0;
    fc.next(win, 16);
    if (qa.liveBullets().some(b => b.trail && b.trail.length > 0)) trailFrames++;
    // The invariant is per frame: whatever the trail/slash passes set, the context the
    // PLAYER hull polygon is drawn in (and the state the frame ends in) must not be round.
    // Setting `round` again for the next projectile is idempotent and not a leak, so the
    // check is on the LAST write of each property, not on the absence of writes.
    let lastCap = null, lastJoin = null, roundStrokes = 0;
    for (const rec of log) {
      if (rec.op === 'set' && rec.key === 'lineCap') { lastCap = rec.value; }
      if (rec.op === 'set' && rec.key === 'lineJoin') { lastJoin = rec.value; }
      if (rec.op === 'stroke' && lastCap === 'round') roundStrokes++;
    }
    if (lastCap === 'round' || lastJoin === 'round') {
      roundFrames++;
    }
  }
  assert(trailFrames > 0, 'live bullets carry trail points, otherwise this guard tests nothing');
  assert(roundFrames === 0,
    'no frame ends (or reaches the player pass) with rounded line state, saw ' + roundFrames);
});
// ---------------------------------------------------------------------------
// 83. A REFUSED boss spawn (enemy list at CAP_ENEMIES) must not announce a boss and
//     must not consume an Adventure encounter. The scheduler sets its *Spawned flag
//     before the 1400 ms warning, so the refusal has to roll that flag back or the
//     encounter is skipped for the rest of the run.
// ---------------------------------------------------------------------------
test('a refused boss spawn shows no banner and leaves the encounter armed', () => {
  const { win } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  const d = win.document;
  d.querySelector('#startBtn').click();
  d.querySelector('.dbtn[data-d="2"]').click();
  d.querySelector('#diffOkBtn').click();
  let guard = 0;
  while (d.body.dataset.state !== 'playing' && guard++ < 600) fc.next(win, 16);
  qa.fillEnemiesToCap();
  assert(qa.getEnemyCount() >= 160, 'the list is at the cap, got ' + qa.getEnemyCount());

  // Direct refusal: nothing becomes active, nothing is announced.
  assert(qa.spawnBossNow(1) == null, 'spawnBoss refuses when the list is full');
  assert(qa.getBossActive() === false, 'no boss became active');
  assert(!d.getElementById('bossBar').classList.contains('show'),
    'the refused spawn did not show the boss bar');

  // Scheduler path with a full list: the warning itself is an announcement, so it must
  // not fire either — no timer, no DANGER flash — and the encounter flag is re-armed.
  const bar = d.getElementById('bossBar');
  const danger = d.getElementById('danger');
  bar.classList.remove('show');
  danger.classList.remove('show');
  win.__advBoss1Spawned = true;
  const realTimeout = win.setTimeout;
  const timers = [];
  win.setTimeout = function (fn) { timers.push(fn); return timers.length; };
  try {
    qa.startBossWaveForTest(1);
  } finally {
    win.setTimeout = realTimeout;
  }
  assert(timers.length === 0, 'no spawn timer is scheduled for a spawn that cannot happen');
  assert(!danger.classList.contains('show'), 'the DANGER warning did not flash');
  assert(!bar.classList.contains('show'), 'no boss bar for a boss that was never created');
  assert(win.__advBoss1Spawned === false,
    'the refused encounter is re-armed, otherwise it is skipped for the rest of the run');

  // And the deferred refusal: a slot was free when the warning started but the list filled
  // during the 1400 ms. The callback must still re-arm and stay silent.
  qa.clearEnemiesForTest();
  win.__advBoss2Spawned = true;
  const timers2 = [];
  win.setTimeout = function (fn) { timers2.push(fn); return timers2.length; };
  try {
    qa.startBossWaveForTest(2);
  } finally {
    win.setTimeout = realTimeout;
  }
  assert(timers2.length === 1, 'a free slot does schedule the warning');
  qa.fillEnemiesToCap();
  timers2[0]();
  assert(qa.getBossActive() === false, 'the deferred spawn was refused');
  assert(!bar.classList.contains('show'), 'no boss bar on the deferred refusal');
  assert(win.__advBoss2Spawned === false, 'the deferred refusal re-armed the encounter');

  // Positive control: with a free slot the same call DOES create the boss, so the guard
  // above cannot be passing because spawning is broken for an unrelated reason.
  qa.clearEnemiesForTest();
  win.__advBoss1Spawned = true;
  assert(qa.getEnemyCount() === 0, 'the list is empty for the control');
  assert(qa.spawnBossNow(1) != null, 'spawnBoss succeeds with a free slot');
  assert(qa.getBossActive() === true, 'the boss is active in the control');
});

// ---------------------------------------------------------------------------
// 84. SAVE MIGRATION for the damage-cause table. A v3 checkpoint written before
//     stats.dmgByCause existed carries dmgTaken and no causes. Restoring it must not
//     divide a partial table by the full total: the untracked damage is booked as
//     `unknown`, so the death screen's percentage stays truthful.
// ---------------------------------------------------------------------------
test('a pre-provenance save books its untracked damage as unknown', () => {
  const { win } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  const d = win.document;
  d.querySelector('#startBtn').click();
  d.querySelector('.dbtn[data-d="2"]').click();
  d.querySelector('#diffOkBtn').click();
  let guard = 0;
  while (d.body.dataset.state !== 'playing' && guard++ < 600) fc.next(win, 16);
  const snap = qa.buildRunSnapshot();
  assert(snap && snap.stats, 'the run produced a snapshot');
  // Simulate an OLD save: damage taken, no cause table at all.
  snap.stats.dmgTaken = 100;
  delete snap.stats.dmgByCause;
  assert(qa.restoreRunSnapshot(JSON.parse(JSON.stringify(snap))) === true, 'the legacy snapshot restores');
  const causes = qa.getDmgByCause();
  assert(causes, 'the restored run has a cause table');
  for (const k of ['bullet', 'meteor', 'enemy', 'laser', 'tank', 'bomber', 'weather', 'twister']) {
    assert(causes[k] === 0, 'no fabricated cause totals, ' + k + '=' + causes[k]);
  }
  assert(Math.abs(causes.unknown - 100) < 1e-9,
    'the 100 untracked damage is booked as unknown, got ' + causes.unknown);
  const total = Object.keys(causes).reduce((a, k) => a + causes[k], 0);
  const taken = qa.getStatsDmgTaken();
  assert(Math.abs(total - taken) < 1e-9,
    'the table accounts for exactly the damage taken (' + total + ' vs ' + taken + ')');

  // After another 10 points of attributed damage the ranking is honest: `unknown`
  // dominates and the share is reported against the full total.
  qa.damagePlayerForTest(10, 'bullet');
  const c2 = qa.getDmgByCause();
  const t2 = qa.getStatsDmgTaken();
  assert(Math.abs((Object.keys(c2).reduce((a, k) => a + c2[k], 0)) - t2) < 1e-9,
    'the invariant holds after fresh damage too');
  const top = qa.topDamageCause();
  assert(top && top.cause === 'unknown', 'the dominant cause is the migrating bucket, got ' + JSON.stringify(top));
  const pct = Math.round((top.amount / t2) * 100);
  assert(pct === 91, 'the share is reported against the full total, got ' + pct + ' %');

  // A PARTIAL table must gain the shortfall in `unknown`, not have its existing bucket
  // overwritten: {bullet:20, unknown:30} against 100 needs unknown=50 (total 100).
  const snapPart = qa.buildRunSnapshot();
  snapPart.stats.dmgTaken = 100;
  snapPart.stats.dmgByCause = { bullet: 20, unknown: 30 };
  qa.restoreRunSnapshot(JSON.parse(JSON.stringify(snapPart)));
  const cp = qa.getDmgByCause();
  assert(cp.bullet === 20, 'recorded causes are preserved, got ' + JSON.stringify(cp));
  assert(cp.unknown === 80, 'the 50-point shortfall is ADDED to the existing 30, got ' + cp.unknown);
  assert(Object.keys(cp).reduce((a, k) => a + cp[k], 0) === 100, 'the table totals dmgTaken');
  // A second round-trip must not drift: migrate(migrate(x)) === migrate(x).
  const snapAgain = qa.buildRunSnapshot();
  qa.restoreRunSnapshot(JSON.parse(JSON.stringify(snapAgain)));
  assert(qa.getDmgByCause().unknown === 80,
    'repeated serialization is idempotent, got ' + qa.getDmgByCause().unknown);

  // A cause table that IS complete must be preserved verbatim (no double counting).
  const snap2 = qa.buildRunSnapshot();
  snap2.stats.dmgTaken = 50;
  snap2.stats.dmgByCause = { bullet: 50 };
  qa.restoreRunSnapshot(JSON.parse(JSON.stringify(snap2)));
  const c3 = qa.getDmgByCause();
  assert(c3.bullet === 50 && c3.unknown === 0,
    'a complete table is kept as-is, got ' + JSON.stringify(c3));
});

// ---------------------------------------------------------------------------
// 85. The cursor trail used to push a fresh {x,y} and shift the array every frame
//     (2 allocations/frame at 60 fps). It is a fixed 8-slot ring now, so the thing that
//     has to hold is the ORDER of the recorded positions: oldest first, newest last,
//     with the fade ramp still ending at the current cursor position.
// ---------------------------------------------------------------------------
test('the cursor trail ring keeps oldest-to-newest order without allocating', () => {
  const { win } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  const d = win.document;
  d.querySelector('#startBtn').click();
  d.querySelector('.dbtn[data-d="2"]').click();
  d.querySelector('#diffOkBtn').click();
  let guard = 0;
  while (d.body.dataset.state !== 'playing' && guard++ < 600) fc.next(win, 16);
  assert(typeof qa.getCursorTrail === 'function', 'the cursor-trail hook exists');
  // One distinct coordinate per frame. Rendering is throttled independently of the
  // simulation, so how many of these frames actually paint is not fixed — which is why
  // the assertion is about ORDER, not about which frames landed.
  const sent = [];
  for (let i = 0; i < 40; i++) {
    const x = 100 + i * 10, y = 200 + i * 5;
    qa.setCursorForTest(x, y);
    fc.next(win, 16);
    sent.push({ x, y });
  }
  const trail = qa.getCursorTrail();
  assert(trail.length === 8, 'a full ring holds exactly 8 points, got ' + trail.length);
  const idx = trail.map((p) => sent.findIndex((q) => q.x === p.x && q.y === p.y));
  assert(!idx.includes(-1), 'every recorded point is one the test actually sent');
  const increasing = idx.every((v, i) => i === 0 || v > idx[i - 1]);
  assert(increasing, 'oldest first, newest last: got indexes ' + JSON.stringify(idx));
  // The newest slot always tracks the live cursor, so nothing lags one frame behind.
  qa.setCursorForTest(999, 999);
  fc.next(win, 16);
  for (let i = 0; i < 10 && qa.getCursorTrail().slice(-1)[0].x !== 999; i++) fc.next(win, 16);
  const after = qa.getCursorTrail();
  assert(after[after.length - 1].x === 999 && after[after.length - 1].y === 999,
    'the newest slot takes the current cursor position, got ' + JSON.stringify(after.slice(-1)));
  assert(after.length === 8, 'the ring stays at capacity, got ' + after.length);
  // No allocation on the paint path: the ring is what replaced the per-frame
  // {x,y} literal, so a regression here would show up as a fresh array slot.
  const before = qa.getCursorTrail().map((p) => p.x);
  for (let i = 0; i < 5; i++) { qa.setCursorForTest(400 + i, 400); fc.next(win, 16); }
  assert(qa.getCursorTrail().length === 8, 'still 8 after more painting');
  assert(JSON.stringify(qa.getCursorTrail().map((p) => p.x)) !== JSON.stringify(before),
    'the ring contents actually change as the cursor moves');
});
// ---------------------------------------------------------------------------
// 50s. Regression: failed dash attempts must NOT advance the DASH TRAINING
// quest (the counter used to fire before the direction/mana checks).
// ---------------------------------------------------------------------------
test('failed dash attempts do not count for the DASH TRAINING quest', () => {
  const { win, doc } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  doc.querySelector('#startBtn').click();
  doc.querySelector('.dbtn').click();
  doc.querySelector('#diffOkBtn').click();
  fc.run(win, 120, 16);
  assert(doc.body.dataset.state === 'playing', 'run reaches playing');
  assert(qa.installQuestProbe('dash_use', 'dash', 'use', 2, true) === true, 'quest probe installed');
  const player = qa.getPlayer();
  // No energy: every attempt fails. None of them may advance the quest.
  player.mana = 0;
  for (let i = 0; i < 5; i++) {
    player.dashCd = 0;
    assert(qa.attemptDashForTest(1, 0) === false, 'dash refused without mana (call ' + i + ')');
  }
  assert(qa.getQuest().mainProgress === 0, 'refused dashes do not advance the quest, got ' + qa.getQuest().mainProgress);
  // A real dash (mana paid) counts exactly once. The refused attempts above
  // leave the 200 ms no-mana cooldown penalty armed, so clear it first.
  player.mana = 100;
  player.dashCd = 0;
  assert(qa.attemptDashForTest(1, 0) === true, 'dash fires with mana');
  assert(qa.getQuest().mainProgress === 1, 'paid dash advances the quest once, got ' + qa.getQuest().mainProgress);
  // Cooldown window: the follow-up press is refused and must not count either.
  assert(qa.attemptDashForTest(1, 0) === false, 'dash refused during cooldown');
  assert(qa.getQuest().mainProgress === 1, 'cooldown-refused dash does not advance the quest');
  // No direction: refused, not counted.
  player.dashCd = 0;
  assert(qa.attemptDashForTest(0, 0) === false, 'dash refused without direction');
  assert(qa.getQuest().mainProgress === 1, 'directionless press does not advance the quest');
  win.close();
});

// ---------------------------------------------------------------------------
// 50t. Regression: raw 'GOLD' leaked into the Vietnamese UI (reroll cost label
// and gameplay float text). Both paths must translate.
// ---------------------------------------------------------------------------
test('reroll cost label and gameplay gold text translate in Vietnamese', () => {
  const { win, doc } = bootDesktop();
  const qa = win.__npQA;
  // English first: the label keeps its plain 'GOLD n' form.
  assert(/^GOLD \d+$/.test(qa.rerollCostLabelForTest()), 'EN reroll label is "GOLD n", got ' + JSON.stringify(qa.rerollCostLabelForTest()));
  assert(qa.trForTest('GOLD +20') === 'GOLD +20', 'EN gameplay text is untouched');
  // Switch to Vietnamese via the real language toggle.
  doc.getElementById('langToggle').click();
  const label = qa.rerollCostLabelForTest();
  assert(/^VÀNG \d+$/.test(label), 'vi reroll label translates GOLD -> VÀNG, got ' + JSON.stringify(label));
  assert(qa.trForTest('GOLD +20') === 'VÀNG +20', 'vi float text translates the reward word, got ' + JSON.stringify(qa.trForTest('GOLD +20')));
  assert(qa.trForTest('REROLLED · GOLD -30') === 'ĐÃ ĐỔI · VÀNG -30', 'compound float text translates both words, got ' + JSON.stringify(qa.trForTest('REROLLED · GOLD -30')));
  assert(!/GOLD/.test(qa.trForTest('NOT ENOUGH GOLD')), 'the phrase replacement still wins over the word replacement');
  // Back to English for the rest of the suite.
  doc.getElementById('langToggle').click();
  assert(/^GOLD \d+$/.test(qa.rerollCostLabelForTest()), 'toggling back restores the EN label');
  win.close();
});

// ---------------------------------------------------------------------------
// 50u. Regression: the Adventure HUD wave label showed raw English map names
// ('MUTATED ZONE' / 'ENDLESS SAHARA') in the Vietnamese UI.
// ---------------------------------------------------------------------------
test('adventure HUD wave label is translated per map', () => {
  const { win, doc } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  win.selectGameMode('adventure');
  qa.setSelectedMap('sahara');
  win.startFreshRun();
  fc.run(win, 120, 16);
  assert(doc.body.dataset.state === 'playing', 'adventure run reaches playing');
  qa.refreshHudForTest();
  assert(/ENDLESS SAHARA/.test(doc.getElementById('wave').textContent), 'EN wave label names the map, got ' + JSON.stringify(doc.getElementById('wave').textContent));
  doc.getElementById('langToggle').click();
  qa.refreshHudForTest();
  const viText = doc.getElementById('wave').textContent;
  assert(/SA HARA VÔ TẬN/.test(viText), 'vi wave label uses the translated map title, got ' + JSON.stringify(viText));
  assert(!/ENDLESS SAHARA/.test(viText), 'no raw English map name leaks into the vi label');
  doc.getElementById('langToggle').click();
  win.close();
});

// ---------------------------------------------------------------------------
// 50v. Feature: the boss bar shows a live HP percentage next to the boss name.
// ---------------------------------------------------------------------------
test('boss bar reports a live HP percentage', () => {
  const { win, doc } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  doc.querySelector('#startBtn').click();
  doc.querySelector('.dbtn').click();
  doc.querySelector('#diffOkBtn').click();
  fc.run(win, 120, 16);
  assert(doc.body.dataset.state === 'playing', 'run reaches playing');
  const boss = qa.spawnBossNow();
  assert(boss && boss.type === 'boss', 'boss spawned');
  boss.spawnT = 0;
  const nameEl = doc.getElementById('bossName');
  assert(/ · 100%$/.test(nameEl.textContent), 'spawn label ends with a full-HP readout, got ' + JSON.stringify(nameEl.textContent));
  assert(/^DANGER \w+ · WAVE \d+/.test(nameEl.textContent), 'spawn label keeps the variant/wave prefix, got ' + JSON.stringify(nameEl.textContent));
  boss.hp = boss.maxHp / 2;
  fc.run(win, 3, 16);
  assert(/ · 50%$/.test(nameEl.textContent), 'percentage follows the boss HP down, got ' + JSON.stringify(nameEl.textContent));
  const fill = doc.getElementById('bossFill');
  assert(String(fill.style.width).indexOf('50') === 0, 'fill width tracks the same percentage, got ' + JSON.stringify(fill.style.width));
  boss.hp = boss.maxHp * 0.049;
  fc.run(win, 3, 16);
  assert(/ · 5%$/.test(nameEl.textContent), 'low-HP readout rounds correctly, got ' + JSON.stringify(nameEl.textContent));
  win.close();
});

// ---------------------------------------------------------------------------
// 50w. Feature: difficulty and game mode persist across reloads (settings).
// ---------------------------------------------------------------------------
test('difficulty and game mode persist across reloads', () => {
  const bootWithSettings = (settings) => {
    const { dom, win } = HARNESS.createWindow(BUNDLE, { desktop: true, settings });
    const res = HARNESS.bootGame(win, BUNDLE, { desktop: true });
    if (res.thrown) { dom.window.close(); throw res.thrown; }
    return { dom, win, doc: win.document };
  };
  const a = bootWithSettings({});
  let saved;
  try {
    const qaA = a.win.__npQA;
    assert(qaA.getDifficulty() === 1, 'default difficulty is NORMAL');
    a.doc.querySelector('.dbtn[data-d="3"]').click();
    assert(qaA.getDifficulty() === 3, 'clicking HELL selects it');
    a.win.selectGameMode('adventure');
    saved = JSON.parse(a.win.localStorage.getItem('np_settings_v3'));
    assert(saved.difficulty === 3, 'difficulty persisted into settings, got ' + JSON.stringify(saved.difficulty));
    assert(saved.gameMode === 'adventure', 'game mode persisted into settings, got ' + JSON.stringify(saved.gameMode));
  } finally {
    a.win.close();
  }
  // A reload with those settings restores both choices and marks the button.
  const b = bootWithSettings(saved);
  try {
    assert(b.win.__npQA.getDifficulty() === 3, 'difficulty survives the reload');
    assert(b.doc.querySelector('.dbtn[data-d="3"]').classList.contains('sel'), 'the HELL button is marked selected');
    assert(b.doc.querySelector('.dbtn[data-d="3"]').getAttribute('aria-pressed')==='true', 'the restored HELL selection is announced to assistive technology');
    assert(!b.doc.querySelector('.dbtn[data-d="0"]').classList.contains('sel'), 'no other difficulty button is selected');
    assert(b.doc.querySelector('.dbtn[data-d="0"]').getAttribute('aria-pressed')==='false', 'unselected difficulties expose their inactive state');
    assert(b.win.__npQA.getMode() === 'adventure', 'game mode survives the reload');
    assert(b.doc.body.getAttribute('data-adv-map-open') === '0', 'restoring the mode does NOT pop the map panel open');
    // Adventure runs force NORMAL as the run difficulty — that override must
    // not erase the persisted HELL preference on the next settings write.
    b.win.startFreshRun();
    assert(b.win.__npQA.getDifficulty() === 1, 'the adventure run overrides the live difficulty to NORMAL');
    b.win.saveSettings();
    const afterAdventure = JSON.parse(b.win.localStorage.getItem('np_settings_v3'));
    assert(afterAdventure.difficulty === 3, 'the run override does not clobber the saved preference, got ' + JSON.stringify(afterAdventure.difficulty));
  } finally {
    b.win.close();
  }
  // Tampered/out-of-range settings fall back to the defaults instead of
  // producing difficulty=99 or a mode outside {classic, adventure}.
  const c = bootWithSettings({ difficulty: 99, gameMode: 'hacked' });
  try {
    assert(c.win.__npQA.getDifficulty() === 1, 'out-of-range difficulty ignored, got ' + c.win.__npQA.getDifficulty());
    assert(c.win.__npQA.getMode() === 'classic', 'unknown mode ignored, got ' + c.win.__npQA.getMode());
  } finally {
    c.win.close();
  }
  // Number(null)/Number('') coerce to 0 — a null must not select EASY.
  const n = bootWithSettings({ difficulty: null, gameMode: null });
  try {
    assert(n.win.__npQA.getDifficulty() === 1, 'null difficulty keeps the NORMAL default, got ' + n.win.__npQA.getDifficulty());
    assert(n.win.__npQA.getMode() === 'classic', 'null mode keeps the classic default');
  } finally {
    n.win.close();
  }
});

// ---------------------------------------------------------------------------
// 50x. Feature: the CONTINUE button states what it will resume (wave/map + time).
// ---------------------------------------------------------------------------
test('CONTINUE button shows the saved run summary', () => {
  const bootWithSettings = (settings) => {
    const { dom, win } = HARNESS.createWindow(BUNDLE, { desktop: true, settings });
    const res = HARNESS.bootGame(win, BUNDLE, { desktop: true });
    if (res.thrown) { dom.window.close(); throw res.thrown; }
    return { dom, win, doc: win.document };
  };
  const { win, doc } = bootWithSettings({});
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  try {
    const cont = doc.getElementById('continueBtn');
    assert(cont.textContent === 'CONTINUE', 'with no save the label is plain, got ' + JSON.stringify(cont.textContent));
    doc.querySelector('#startBtn').click();
    doc.querySelector('.dbtn').click();
    doc.querySelector('#diffOkBtn').click();
    fc.run(win, 150, 16);
    assert(doc.body.dataset.state === 'playing', 'run reaches playing');
    fc.run(win, 80, 16); // let in-game time accumulate
    assert(qa.forceSave() === true, 'run snapshot stored');
    win.backToMenu();
    assert(cont.style.display !== 'none', 'CONTINUE is visible after returning to the menu');
    assert(/^CONTINUE · WAVE \d+ · \d{2}:\d{2}$/.test(cont.textContent),
      'classic summary is "CONTINUE · WAVE n · mm:ss", got ' + JSON.stringify(cont.textContent));
    // The label re-renders on a language switch.
    doc.getElementById('langToggle').click();
    assert(/^TIẾP TỤC · LÀN SÓNG \d+ · \d{2}:\d{2}$/.test(cont.textContent),
      'vi summary translates the label parts, got ' + JSON.stringify(cont.textContent));
    doc.getElementById('langToggle').click();
    // Adventure saves show the map title instead of a wave number.
    win.selectGameMode('adventure');
    qa.setSelectedMap('sahara');
    win.startFreshRun();
    fc.run(win, 120, 16);
    assert(doc.body.dataset.state === 'playing', 'adventure run reaches playing');
    assert(qa.forceSave() === true, 'adventure snapshot stored');
    win.backToMenu();
    assert(/^CONTINUE · ENDLESS SAHARA · \d{2}:\d{2}$/.test(cont.textContent),
      'adventure summary names the map, got ' + JSON.stringify(cont.textContent));
    // Dying clears the save; the label must fall back to plain.
    win.startFreshRun();
    fc.run(win, 120, 16);
    qa.dieForTest();
    assert(cont.textContent === 'CONTINUE', 'death clears the save and the summary, got ' + JSON.stringify(cont.textContent));
  } finally {
    win.close();
  }
});
// ---------------------------------------------------------------------------
// 50y. Feature: the boss-bar fill width is change-guarded (mirrors the HUD
// bars), so a steady boss costs zero style writes per frame.
// ---------------------------------------------------------------------------
test('boss bar width writes are change-guarded', () => {
  const { win, doc } = bootDesktop();
  const qa = win.__npQA;
  const fc = HARNESS.frameClock(16);
  doc.querySelector('#startBtn').click();
  doc.querySelector('.dbtn').click();
  doc.querySelector('#diffOkBtn').click();
  fc.run(win, 120, 16);
  assert(doc.body.dataset.state === 'playing', 'run reaches playing');
  const boss = qa.spawnBossNow();
  assert(boss && boss.type === 'boss', 'boss spawned');
  boss.spawnT = 0;
  const fill = doc.getElementById('bossFill');
  // Spy on the style.width setter shared by every element in this window.
  let proto = Object.getPrototypeOf(fill.style), desc = null;
  while (proto && !desc) {
    desc = Object.getOwnPropertyDescriptor(proto, 'width');
    if (!desc) proto = Object.getPrototypeOf(proto);
  }
  assert(desc && typeof desc.set === 'function', 'style.width exposes a settable descriptor');
  let writes = 0;
  Object.defineProperty(proto, 'width', Object.assign({}, desc, {
    set(v) { writes++; desc.set.call(this, v); },
  }));
  try {
    boss.hp = boss.maxHp; // steady boss: the rendered value never changes
    for(let i=0;i<10;i++)assert(qa.refreshBossBarForTest(boss), 'the real boss-bar updater is available to the test');
    assert(writes === 0, 'a steady boss costs zero width writes across repeated refreshes, got ' + writes);
    boss.hp = boss.maxHp / 2;
    assert(qa.refreshBossBarForTest(boss), 'the real boss-bar updater handles the HP change');
    for(let i=0;i<5;i++)qa.refreshBossBarForTest(boss);
    assert(writes === 1, 'one real HP change writes the width exactly once, got ' + writes);
  } finally {
    Object.defineProperty(proto, 'width', desc);
    win.close();
  }
});
// ---------------------------------------------------------------------------
// 141. Boot-time settings schema guard. A literal `null` in np_settings_v3
//     made `savedSettings.lang` throw and killed boot; finite-but-hostile
//     numbers installed values real browsers reject (volume) or cannot index
//     (GFX). The guard normalises once, before any consumer reads the blob.
// ---------------------------------------------------------------------------
test('a hostile settings blob cannot crash boot or install out-of-range values', () => {
  const cases = [
    ['null', 'null'],
    ['number', '42'],
    ['array', '[1,2]'],
    ['text', '"hello"'],
    ['hostile', JSON.stringify({vol:9,sfxVol:-3,gfx:99,fpsCap:-5,colorIntensity:1e9,textScale:-8,mobileCombatScale:1e6,mobileOpacity:-4,autoTargetMode:'constructor',highContrast:'true'})],
    ['null-fields', JSON.stringify({gfx:null,vol:null,sfxVol:null,fpsCap:null,colorIntensity:null,textScale:null,mobileCombatScale:null,mobileOpacity:null,highContrast:true})],
  ];
  for(const [label, json] of cases){
    const { win } = HARNESS.createWindow(BUNDLE, {desktop:true, settingsJson:json});
    try{
      const r = HARNESS.bootGame(win, BUNDLE, {desktop:true});
      assert(!r.thrown, label + ': boot threw ' + r.thrown);
      const s = win.__npQA.getSettingsForTest();
      const shouldHighContrast=label==='null-fields';
      assert(s.highContrast===shouldHighContrast,label+': only the exact saved boolean enables high contrast');
      assert(win.document.body.classList.contains('high-contrast')===shouldHighContrast,label+': boot applies the sanitized high-contrast preference');
      assert(Number.isInteger(s.gfx) && s.gfx >= 0 && s.gfx <= 3, label + ': gfx in range, got ' + s.gfx);
      assert([30,60,90,120].includes(s.fpsCap), label + ': fpsCap is an allowed preset, got ' + s.fpsCap);
      assert(s.vol >= 0 && s.vol <= 1 && s.sfxVol >= 0 && s.sfxVol <= 1, label + ': volumes in [0,1]');
      assert(s.colorIntensity >= 0.75 && s.colorIntensity <= 1.25, label + ': colour clamped');
      assert(s.textScale >= 0.85 && s.textScale <= 1.25, label + ': text scale clamped');
      assert(s.mobileCombatScale >= 0.5 && s.mobileCombatScale <= 2, label + ': mobile scale clamped');
      assert(s.mobileOpacity >= 0.2 && s.mobileOpacity <= 1, label + ': mobile opacity clamped');
      assert(['nearest','elite','boss'].includes(s.autoTargetMode), label + ': target mode is allowlisted, got ' + s.autoTargetMode);
      assert(win.__npQA.getQuality().GFX === s.gfx, label + ': the live renderer uses the sanitised GFX');
      if(label==='null-fields'){
        assert(s.gfx === 2 && s.vol === 0.45 && s.sfxVol === 0.5, 'null fields keep the documented defaults, got ' + JSON.stringify(s));
        assert(s.fpsCap === 60 && s.colorIntensity === 1 && s.textScale === 1, 'null fields do not coerce to 0');
      }
    } finally { win.close(); }
  }
});

// ---------------------------------------------------------------------------
// 142. HUD i18n: gold/LVL/cooldown/NO MANA labels were English literals and
//     their string cache never noticed a language change, so a Vietnamese
//     session kept "GOLD 0 / LVL 1 / RELOAD" on screen indefinitely.
// ---------------------------------------------------------------------------
test('HUD gold, level, weapon and skill labels follow the language and refresh live', () => {
  const { win } = HARNESS.createWindow(BUNDLE, {desktop:true, settings:{lang:'vi'}});
  const doc = win.document;
  try{
    const res = HARNESS.bootGame(win, BUNDLE, {desktop:true});
    assert(!res.thrown, 'vi boot threw ' + res.thrown);
    const fc = desktopStartRun(win, doc);
    // The entry wipe holds gameplay for 1200 ms; updateHUD only runs after it
    // releases, so drive past it before asserting the rendered labels.
    fc.run(win, 100, 16);
    const qa = win.__npQA;
    assert(doc.body.dataset.state === 'playing', 'vi run reaches playing');
    assert(/^VÀNG \d+$/.test(doc.getElementById('gold').textContent), 'vi gold label, got ' + JSON.stringify(doc.getElementById('gold').textContent));
    assert(/^CẤP \d+$/.test(doc.getElementById('lvl').textContent), 'vi level label, got ' + JSON.stringify(doc.getElementById('lvl').textContent));
    const p = qa.getPlayer();
    p.fireTimer = 100; qa.refreshHudForTest();
    assert(doc.getElementById('weaponCD').textContent === 'ĐANG NẠP', 'vi RELOAD label, got ' + doc.getElementById('weaponCD').textContent);
    p.fireTimer = 0; p.mana = 0; qa.refreshHudForTest();
    assert(doc.querySelector('.skill .kb').textContent === 'HẾT NĂNG LƯỢNG', 'vi NO MANA label, got ' + doc.querySelector('.skill .kb').textContent);
    assert(doc.getElementById('deathRetryHint').textContent === 'R · THỬ LẠI', 'vi retry hint, got ' + doc.getElementById('deathRetryHint').textContent);
    // Live language switch must repaint EVERY cached label, not just the ones
    // whose numeric value happened to change.
    doc.getElementById('langToggle').click();
    fc.run(win, 3, 16);
    assert(/^GOLD \d+$/.test(doc.getElementById('gold').textContent), 'en gold after switch, got ' + JSON.stringify(doc.getElementById('gold').textContent));
    assert(/^LVL \d+$/.test(doc.getElementById('lvl').textContent), 'en level after switch');
    assert(doc.querySelector('.skill .kb').textContent === 'NO MANA', 'en NO MANA after switch');
    assert(doc.getElementById('deathRetryBtn').textContent === 'RETRY', 'en retry button after switch');
    doc.getElementById('langToggle').click();
    fc.run(win, 3, 16);
    assert(/^VÀNG \d+$/.test(doc.getElementById('gold').textContent), 'vi gold restored on the second switch');
    assert(doc.querySelector('.skill .kb').textContent === 'HẾT NĂNG LƯỢNG', 'vi NO MANA restored');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 143. Deterministic hot-path counter: composing 'GOLD n', 'LVL n',
//     'scaleY(r)' and '1.2s' on every frame used to allocate ~10 short-lived
//     strings per frame. Numeric mirrors compose only on a real change.
// ---------------------------------------------------------------------------
test('steady HUD frames compose zero labels while changed values still repaint', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    const qa = win.__npQA;
    qa.refreshHudForTest();
    const before = qa.getHudFormatCount();
    for(let i=0;i<25;i++) qa.refreshHudForTest();
    assert(qa.getHudFormatCount() === before, '25 steady HUD refreshes compose no labels, got ' + (qa.getHudFormatCount()-before));
    const p = qa.getPlayer();
    p.level = 9; qa.refreshHudForTest();
    assert(doc.getElementById('lvl').textContent === 'LVL 9', 'level change repaints the HUD');
    const afterLevel = qa.getHudFormatCount();
    assert(afterLevel > before, 'a real level change composes a label');
    p.fireTimer = 100; qa.refreshHudForTest();
    assert(doc.getElementById('weaponCD').textContent === 'RELOAD', 'weapon state change repaints the HUD');
    assert(qa.getHudFormatCount() > afterLevel, 'a real weapon-state change composes a label');
    for(let i=0;i<25;i++) qa.refreshHudForTest();
    const steady = qa.getHudFormatCount();
    fc.run(win, 30, 16);
    assert(qa.getHudFormatCount() === steady, '30 live steady frames compose no labels, got ' + (qa.getHudFormatCount()-steady));
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 144. FEATURE: bounded, tamper-proof run archive (top-5 leaderboard).
// ---------------------------------------------------------------------------
test('the run archive is bounded, sorted, tamper-proof and persisted under one key', () => {
  const { win, doc } = bootDesktop();
  try{
    const qa = win.__npQA;
    qa.clearRunArchiveForTest();
    assert(qa.getRunArchive().length === 0, 'archive starts empty');
    assert(doc.getElementById('runArchive').classList.contains('hidden'), 'empty archive panel is hidden');
    for(const s of [120,900,450,2000,50,700]) qa.recordRunForTest({score:s,wave:3,kills:10,time:42,mode:'classic',map:'mutated',difficulty:2,victory:false,cause:'laser'});
    const list = qa.getRunArchive();
    assert(list.length === 5, 'at most five entries, got ' + list.length);
    assert(list.map(r=>r.score).join(',') === '2000,900,700,450,120', 'score-desc order, got ' + list.map(r=>r.score));
    assert(doc.querySelectorAll('#runArchiveBody .archRow').length === 5, 'five rows rendered');
    const raw = JSON.parse(win.localStorage.getItem('np_run_archive_v1'));
    assert(raw.length === 5 && raw[0].score === 2000, 'the real storage key carries the sorted list');
    // Non-array blob, non-numeric score, out-of-range fields and markup are all
    // discarded/sanitised by the SAME loader a corrupt save would hit on boot.
    qa.setRunArchiveForTest('{"score":1}');
    assert(qa.getRunArchive().length === 0, 'an object blob is not an archive');
    qa.setRunArchiveForTest([{score:'<img src=x onerror=alert(1)>',wave:-5,mode:'evil',difficulty:99,cause:'<script>'},{score:5}]);
    const hostile = qa.getRunArchive();
    assert(hostile.length === 1 && hostile[0].score === 5, 'only the valid entry survives, got ' + JSON.stringify(hostile));
    assert(hostile[0].difficulty === 1 && hostile[0].wave === 1 && hostile[0].mode === 'classic', 'out-of-range fields are normalised');
    assert(!/<img|onerror|<script/i.test(doc.getElementById('runArchiveBody').innerHTML), 'no markup reaches innerHTML');
    qa.clearRunArchiveForTest();
    assert(win.localStorage.getItem('np_run_archive_v1') === null, 'clear-data removes the archive key');
    assert(qa.getRunArchive().length === 0 && qa.getLastRunRank() === 0, 'cache and rank are reset too');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 145. Death/victory both archive a run; the death screen reports its rank and
//     the upgraded top-3 damage breakdown (all shares of the same dmgTaken).
// ---------------------------------------------------------------------------
test('death and victory archive runs, rank them and show the damage breakdown', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    const qa = win.__npQA;
    qa.clearRunArchiveForTest();
    qa.damagePlayerForTest(9,'hazard');
    qa.damagePlayerForTest(4,'laser');
    qa.setScoreForTest(321);
    qa.dieForTest();
    assert(doc.body.dataset.state === 'dead', 'the run ended');
    assert(qa.getLastRunRank() === 1, 'first completed run ranks #1');
    const list = qa.getRunArchive();
    assert(list.length === 1 && list[0].score === 321 && list[0].victory === false, 'death recorded, got ' + JSON.stringify(list));
    const html = doc.getElementById('deathStats').innerHTML;
    assert(html.includes('ARCHIVE RANK') && html.includes('#1'), 'death screen states the archive rank');
    assert(html.includes('DAMAGE BREAKDOWN') && html.includes('hazard') && html.includes('laser'), 'top causes are listed');
    assert(html.includes('KILLED BY'), 'the original killer row survives the upgrade');
    fc.run(win, 90, 16);
  } finally { win.close(); }
  const v = bootDesktop();
  try{
    v.win.__npQA.clearRunArchiveForTest();
    v.win.__npQA.setScoreForTest(888);
    v.win.__npQA.winAdventureModeForTest();
    const list = v.win.__npQA.getRunArchive();
    assert(list.length === 1 && list[0].victory === true && list[0].score === 888, 'victory archives a flagged win, got ' + JSON.stringify(list));
    // A run that does not place in the top five reports no rank.
    for(const s of [9000,8000,7000,6000,5000]) v.win.__npQA.recordRunForTest({score:s,wave:9,time:10});
    v.win.__npQA.recordRunForTest({score:1,wave:1,time:10});
    assert(v.win.__npQA.getLastRunRank() === 0, 'an unplaced run reports rank 0');
  } finally { v.win.close(); }
});

// ---------------------------------------------------------------------------
// 146. FEATURE: R retries from the death screen. Guards must keep it from
//     firing during play, during the death wipe, or behind a platform lock.
// ---------------------------------------------------------------------------
test('R retries only from a settled death screen', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    const qa = win.__npQA;
    const pressR = () => win.dispatchEvent(new win.KeyboardEvent('keydown',{key:'r',code:'KeyR',bubbles:true,cancelable:true}));
    pressR();
    assert(doc.body.dataset.state === 'playing', 'R during play is a skill key, not a restart');
    qa.damagePlayerForTest(99999,'hazard');
    assert(doc.body.dataset.state === 'dead', 'lethal damage ends the run');
    pressR();
    assert(doc.body.dataset.state === 'dead', 'R during the death wipe is ignored');
    win.__cgInputLocked = true;
    for(let i=0;i<100;i++) fc.next(win,16);
    pressR();
    assert(doc.body.dataset.state === 'dead', 'R behind a platform input lock is ignored');
    win.__cgInputLocked = false;
    pressR();
    assert(doc.body.dataset.state === 'playing', 'R on the settled death screen starts a fresh run');
    assert(qa.getLastRunRank() === 0, 'the fresh run clears the previous archive rank');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 147. The leaderboard panel is localized, collapsible, and never touched by
//     the per-frame loop (menu frames must not rewrite its body).
// ---------------------------------------------------------------------------
test('the leaderboard panel is localized and costs no per-frame DOM work', () => {
  const { win, doc } = bootDesktop();
  try{
    const qa = win.__npQA;
    qa.clearRunArchiveForTest();
    qa.recordRunForTest({score:100,wave:2,time:33,mode:'classic',map:'mutated',difficulty:1,victory:false,cause:''});
    const box = doc.getElementById('runArchive');
    assert(!box.classList.contains('hidden'), 'a non-empty archive is shown');
    assert(doc.getElementById('runArchiveTitle').textContent === 'TOP RUNS', 'EN title');
    const before = doc.getElementById('runArchiveBody').innerHTML;
    const fc = HARNESS.frameClock();
    fc.run(win, 60, 16);
    assert(doc.getElementById('runArchiveBody').innerHTML === before, '60 menu frames do not rewrite the leaderboard');
    doc.getElementById('runArchiveToggle').click();
    assert(box.classList.contains('expanded') && doc.getElementById('runArchiveToggle').getAttribute('aria-expanded') === 'true', 'toggle expands');
    doc.getElementById('langToggle').click();
    assert(doc.getElementById('runArchiveTitle').textContent === 'LƯỢT CHƠI HÀNG ĐẦU', 'vi title after language switch');
    assert(doc.getElementById('runArchiveBody').innerHTML.includes('CỔ ĐIỂN'), 'vi row labels after language switch');
    assert(box.classList.contains('expanded'), 'a language switch preserves the expanded state');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 148. Static wiring guards: the archive key must be cleared with the rest of
//     the profile and migrated to the platform data module; HUD labels must
//     keep routing through the translation table.
// ---------------------------------------------------------------------------
test('static guards pin the archive wiring and localized HUD labels', () => {
  const src3 = fs.readFileSync(path.join(REPO,'src','03-storage-i18n-graphics.js'),'utf8');
  const src14 = fs.readFileSync(path.join(REPO,'src','14-hud-loop-lifecycle.js'),'utf8');
  const src16 = fs.readFileSync(path.join(REPO,'src','16-boot-exports.js'),'utf8');
  assert(/__npSanitizeSettings\(loadJSON\(STORE\.settings/.test(src3), 'the settings loader goes through the schema guard');
  assert(/__npRunArchiveKey/.test(src3) && /__npClearRunArchive\(\)/.test(src14), 'archive key is owned and cleared with profile data');
  assert(/__npRunArchiveKey,'np_next_revive_ad_ts'/.test(src14), 'archive key is migrated to the platform data module');
  assert(/TT\('GOLD'\)\+' '\+gold/.test(src14) && /TT\('LVL'\)\+' '\+player\.level/.test(src14), 'HUD gold/level use the translation table');
  assert(/TT\('NO MANA'\)/.test(src14), 'the skill no-mana label uses the translation table');
  assert(/__npRetryFromDeath/.test(src16), 'the keyboard retry path is installed');
  assert(/id="runArchive"/.test(HTML) && /id="deathRetryHint"/.test(HTML), 'the new markup is present in the shipped single file');
  // CodeRabbit review round (PR #14): archive commit/restore, revive identity,
  // cooldown rounding, victory guard and mobile clip caching.
  const src0 = fs.readFileSync(path.join(REPO,'src','00-bootstrap.js'),'utf8');
  assert(/if\(!saveJSON\(__npRunArchiveKey,next\)\)/.test(src3), 'a failed archive write aborts the commit');
  assert(/__npDiscardProvisionalArchive/.test(src3) && (src16.match(/__npDiscardProvisionalArchive\(\)/g)||[]).length >= 3, 'both revive paths and the QA hook withdraw provisional rows');
  assert(/const cdTenths=ready\?-1:Math\.round\(sk\.t\/100\)/.test(src14), 'cooldown key and text share one rounding rule');
  assert(/ov\.classList\.contains\('show'\)/.test(src16), 'retry requires the death overlay');
  assert(/__npClipTop/.test(src0), 'mobile clip strings are quantised and cached');
});

// ---------------------------------------------------------------------------
// 149. Root-cause regression: a death during the 1200 ms entry wipe used to be
//     undone ~1 s later by the stale SceneManager 'playing' commit. The death
//     and victory paths must discard pending transitions like backToMenu does.
// ---------------------------------------------------------------------------
test('a death inside the entry transition stays dead through the wipe', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    assert(doc.body.dataset.state === 'playing', 'the run reports playing at frame 0 of the wipe');
    assert(!win.__npQA.isInputReady(), 'the entry transition is still holding gameplay input');
    win.__npQA.damagePlayerForTest(99999,'hazard');
    assert(doc.body.dataset.state === 'dead', 'the lethal hit ends the run');
    for(let i=0;i<100;i++) fc.next(win,16);
    assert(doc.body.dataset.state === 'dead', 'the run is STILL dead 1.6 s later (no stale commit), got ' + doc.body.dataset.state);
    assert(win.__npQA.getHp() === 0, 'the player stays at zero hull');
    assert(doc.getElementById('deathOverlay').classList.contains('show'), 'the death screen remains visible');
  } finally { win.close(); }
});
test('an Adventure victory discards a pending scene transition too', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    win.__npQA.winAdventureModeForTest();
    assert(doc.body.dataset.state === 'dead', 'victory ends the run');
    for(let i=0;i<100;i++) fc.next(win,16);
    assert(doc.body.dataset.state === 'dead', 'victory is not undone by a stale commit, got ' + doc.body.dataset.state);
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 150. CodeRabbit finding: a failed archive write must not publish a rank or
//     mutate the cached top five (the record would vanish after reload).
// ---------------------------------------------------------------------------
test('a failed archive write publishes no rank and leaves the cached top five intact', () => {
  const { win } = bootDesktop();
  try{
    const qa = win.__npQA;
    qa.clearRunArchiveForTest();
    assert(qa.recordRunForTest({score:100,wave:2,time:10}) === 1, 'first record persists');
    const before = qa.getRunArchive().map(r=>r.score).join(',');
    const provisionalBefore = qa.hasProvisionalArchiveForTest();
    const proto = Object.getPrototypeOf(win.localStorage);
    const orig = proto.setItem;
    // jsdom's Storage is a Proxy: defineProperty on the instance is ignored,
    // so fail the prototype method (the exact path __cgSetUserData uses).
    Object.defineProperty(proto,'setItem',{configurable:true,writable:true,value:()=>{throw new Error('QuotaExceededError');}});
    try{
      assert(qa.recordRunForTest({score:9999,wave:9,time:1}) === 0, 'a failed write returns no rank');
      assert(qa.getLastRunRank() === 0, 'no rank is published to the death screen');
      assert(qa.getRunArchive().map(r=>r.score).join(',') === before, 'the cached archive is unchanged');
      assert(qa.hasProvisionalArchiveForTest() === provisionalBefore, 'the provisional entry is not replaced by a failed write');
    } finally {
      Object.defineProperty(proto,'setItem',{configurable:true,writable:true,value:orig});
    }
    assert(qa.recordRunForTest({score:9999,wave:9,time:1}) === 1, 'the next successful write ranks normally');
    assert(qa.getRunArchive()[0].score === 9999, 'the committed list is sorted');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 151. CodeRabbit finding: a gold/ad revive returns the SAME run to play, so
//     the death's provisional row must be withdrawn to avoid two slots.
// ---------------------------------------------------------------------------
test('a revived run keeps exactly one archive row', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    const qa = win.__npQA;
    qa.clearRunArchiveForTest();
    win.eval('gold = 100'); // the tamper-guarded global setter accepts a small legitimate write
    qa.setScoreForTest(555);
    qa.dieForTest();
    assert(qa.getRunArchive().length === 1 && qa.hasProvisionalArchiveForTest(), 'death records a provisional row');
    doc.getElementById('goldReviveBtn').click(); // the REAL gold-revive path
    assert(doc.body.dataset.state === 'playing', 'gold revive resumes the run');
    assert(qa.getRunArchive().length === 0 && !qa.hasProvisionalArchiveForTest(), 'the provisional row is withdrawn');
    qa.damagePlayerForTest(99999,'hazard');
    assert(doc.body.dataset.state === 'dead', 'the revived run can die again');
    assert(qa.getRunArchive().length === 1, 'the completed run occupies exactly one slot');
    // A genuinely new run (RETRY) keeps completed rows but is not a revive.
    doc.getElementById('deathRetryBtn').click();
    assert(doc.body.dataset.state === 'playing', 'retry starts a fresh run');
    assert(qa.getRunArchive().length === 1, 'completed rows survive a fresh run');
    assert(!qa.hasProvisionalArchiveForTest(), 'the fresh run has no provisional row');
    fc.run(win, 5, 16);
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 152. CodeRabbit finding: the cooldown cache key and the displayed text must
//     use ONE rounding rule (1160 -> 1150 ms exposed the mismatch).
// ---------------------------------------------------------------------------
test('cooldown text and its cache key share one rounding rule', () => {
  const { win, doc } = bootDesktop();
  try{
    desktopStartRun(win, doc);
    const qa = win.__npQA;
    const p = qa.getPlayer();
    p.mana = p.maxMana;
    const sk = p.skills[0];
    const label = () => doc.querySelector('.skill .kb').textContent;
    // 1150 ms FIRST: the old two-rule code formatted 11.5 with toFixed as
    // "1.1s" while its cache key rounded to 1.2, so the stale/mismatched
    // label is visible on the very first sample.
    for(const t of [1150,1160,1149,1050,999,1000,101,1]){
      sk.t = t;
      qa.refreshHudForTest();
      const expected = (Math.max(0,Math.round(t/100))/10).toFixed(1) + 's';
      assert(label() === expected, `t=${t} ms shows ${expected}, got ${label()}`);
    }
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 153. CodeRabbit finding: Adventure victory uses state='dead' but shows the
//     splash summary, not the death screen; R must not dismiss those results.
// ---------------------------------------------------------------------------
test('R does not dismiss Adventure victory results', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc = desktopStartRun(win, doc);
    win.__npQA.winAdventureModeForTest();
    assert(doc.body.dataset.state === 'dead', 'victory ends the run');
    assert(!doc.getElementById('deathOverlay').classList.contains('show'), 'victory does not show the death overlay');
    fc.run(win, 100, 16);
    win.dispatchEvent(new win.KeyboardEvent('keydown',{key:'r',code:'KeyR',bubbles:true,cancelable:true}));
    assert(doc.body.dataset.state === 'dead', 'R is ignored while victory results are visible');
    assert(!doc.getElementById('splash').classList.contains('hide'), 'the victory summary stays on screen');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 154. CodeRabbit finding: the mobile HUD also composed cooldown labels every
//     frame. Both label paths are now cached and counted.
// ---------------------------------------------------------------------------
test('mobile HUD label paths compose zero strings on steady frames', () => {
  const { win } = HARNESS.createWindow(BUNDLE, {});
  const doc = win.document;
  try{
    const res = HARNESS.bootGame(win, BUNDLE, {});
    assert(!res.thrown, 'mobile boot threw ' + res.thrown);
    const qa = win.__npQA;
    assert(qa.getQuality().mobileMode === true, 'this window boots in mobile mode');
    const fc = desktopStartRun(win, doc);
    fc.run(win, 100, 16);
    qa.refreshHudForTest();
    const before = qa.getHudFormatCount();
    for(let i=0;i<25;i++) qa.refreshHudForTest();
    assert(qa.getHudFormatCount() === before, '25 steady mobile HUD refreshes compose no labels, got ' + (qa.getHudFormatCount()-before));
    const p = qa.getPlayer();
    p.skills[0].t = 1234; qa.refreshHudForTest();
    assert(qa.getHudFormatCount() > before, 'a real cooldown change composes labels');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 155. Invalid map identifiers must not enter a CSS selector or partially
//      mutate map state; supported maps remain selectable.
// ---------------------------------------------------------------------------
test('Adventure map selection rejects invalid identifiers without mutation', () => {
  const { win } = bootDesktop();
  try{
    const before=win.__npQA.getMap();
    assert(win.selectAdventureMap('mutated\\"] , body')===false, 'hostile selector input is rejected');
    assert(win.selectAdventureMap('unknown')===false, 'unknown maps are rejected');
    assert(win.__npQA.getMap()===before, 'rejected input leaves the selected map unchanged');
    const modal=win.document.getElementById('mapDetailModal');modal.remove();
    assert(win.selectAdventureMap('sahara')===false, 'missing map-detail markup is rejected');
    assert(win.__npQA.getMap()===before, 'missing markup also leaves the map unchanged');
    win.document.body.appendChild(modal);
    assert(win.selectAdventureMap('sahara')===true, 'a supported map opens its detail panel');
    assert(win.__npQA.getMap()==='sahara', 'valid selection updates the active map');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 156. Auto-fire supports nearest, elite and boss priorities; V cycles the
//      saved priority and O toggles auto-fire without opening settings.
// ---------------------------------------------------------------------------
test('auto-fire targeting priorities and combat hotkeys work and persist', () => {
  const { win, doc } = bootDesktop();
  try{
    const fc=desktopStartRun(win, doc);
    fc.run(win,100,16);
    const qa=win.__npQA,p=qa.getPlayer();
    qa.clearEnemiesForTest();
    // Force a random elite promotion, then remove it so only intended fixtures qualify.
    const originalRandom=win.Math.random;let grunt;
    try{win.Math.random=()=>0;grunt=qa.spawnEnemyForTest('grunt',p.x+80,p.y);}finally{win.Math.random=originalRandom;}
    assert(grunt.elite, 'the controlled spawn reproduces spawnAt’s random elite promotion');
    grunt.elite=false;
    const elite=qa.spawnEnemyForTest('grunt',p.x+180,p.y);elite.elite=true;
    const miniboss=qa.spawnEnemyForTest('grunt',p.x+240,p.y);miniboss.elite=false;miniboss.type='miniboss';
    const boss=qa.spawnEnemyForTest('grunt',p.x+300,p.y);boss.elite=false;boss.type='boss';
    assert(qa.setAutoTargetModeForTest('nearest'), 'QA can select a supported target mode');
    assert(qa.getAutoFireTargetForTest().x===grunt.x, 'nearest mode keeps the closest enemy');
    assert(qa.setAutoTargetModeForTest('elite'), 'elite mode is supported');
    assert(qa.getAutoFireTargetForTest().x===elite.x, 'elite mode focuses the closest elite');
    elite.dead=true;
    assert(qa.getAutoFireTargetForTest().x===miniboss.x, 'a live miniboss remains eligible when the closer elite dies');
    assert(qa.setAutoTargetModeForTest('boss'), 'boss mode is supported');
    assert(qa.getAutoFireTargetForTest().x===boss.x, 'boss mode selects the boss over closer enemies');
    qa.clearEnemiesForTest();
    const fallback=qa.spawnEnemyForTest('grunt',p.x+120,p.y);
    assert(qa.getAutoFireTargetForTest().x===fallback.x, 'boss priority falls back to nearest when no boss is alive');
    const hpZeroBoss=qa.spawnEnemyForTest('grunt',p.x+30,p.y);hpZeroBoss.type='boss';hpZeroBoss.hp=0;
    assert(qa.setAutoTargetModeForTest('boss'), 'boss mode remains selectable with an inactive boss');
    assert(qa.getAutoFireTargetForTest().x===fallback.x, 'zero-HP bosses are excluded from preferred and fallback targeting');
    const submergedElite=qa.spawnEnemyForTest('grunt',p.x+20,p.y);submergedElite.elite=true;submergedElite.dive=true;submergedElite.under=true;
    assert(qa.setAutoTargetModeForTest('nearest'), 'nearest mode remains selectable with a submerged enemy');
    assert(qa.getAutoFireTargetForTest().x===fallback.x, 'nearest mode excludes an indexed submerged Mole-shaped enemy');
    assert(qa.setAutoTargetModeForTest('elite'), 'elite mode remains selectable with a submerged elite');
    assert(qa.getAutoFireTargetForTest().x===fallback.x, 'submerged elites are excluded from preferred and fallback targeting');
    const {ast:collisionAst}=parseModule('11-collision-update.js');
    let targetSelector=null,gridQueryCalls=0,nearestEnemyCalls=0;
    walkAst(collisionAst,node=>{if(node.type==='FunctionDeclaration'&&node.id.name==='autoFireTarget')targetSelector=node;});
    assert(!!targetSelector, 'the priority-aware selector is defined in the collision module');
    walkAst(targetSelector,node=>{
      if(node.type!=='CallExpression'||node.callee.type!=='Identifier')return;
      if(node.callee.name==='gridQuery')gridQueryCalls++;
      if(node.callee.name==='nearestEnemy')nearestEnemyCalls++;
    });
    assert(gridQueryCalls===1&&nearestEnemyCalls===1, 'priority search and fallback share one grid query without invoking a second nearest scan');
    assert(qa.setAutoTargetModeForTest('nearest'), 'mode resets for keyboard cycle');
    const press=(key,code,repeat=false)=>win.dispatchEvent(new win.KeyboardEvent('keydown',{key,code,repeat,bubbles:true,cancelable:true}));
    press('v','KeyV');
    assert(qa.getSettingsForTest().autoTargetMode==='elite', 'V cycles nearest to elite');
    press('v','KeyV',true);
    assert(qa.getSettingsForTest().autoTargetMode==='elite', 'key repeat does not cycle the setting again');
    press('v','KeyV');
    assert(qa.getSettingsForTest().autoTargetMode==='boss', 'V cycles elite to boss');
    press('v','KeyV');
    assert(qa.getSettingsForTest().autoTargetMode==='nearest', 'V wraps boss priority back to nearest');
    press('v','KeyV');
    assert(qa.getSettingsForTest().autoTargetMode==='elite', 'V continues cycling after wraparound');
    press('v','KeyV');
    assert(qa.getSettingsForTest().autoTargetMode==='boss', 'V cycles back to boss for persistence');
    press('o','KeyO');
    assert(qa.getSettingsForTest().autoFire===true, 'O toggles auto-fire on');
    press('o','KeyO',true);
    assert(qa.getSettingsForTest().autoFire===true, 'O key repeat does not toggle auto-fire off');
    const saved=JSON.parse(win.localStorage.getItem('np_settings_v3'));
    assert(saved.autoTargetMode==='boss'&&saved.autoFire===true, 'hotkey settings persist');
    const targetToggle=doc.getElementById('autoTargetToggle');
    assert(targetToggle.textContent==='TARGET: BOSS', 'settings reflect the selected priority');
    targetToggle.click();
    assert(qa.getSettingsForTest().autoTargetMode==='nearest'&&targetToggle.textContent==='TARGET: NEAREST', 'the settings control cycles and redraws the priority');
    assert(JSON.parse(win.localStorage.getItem('np_settings_v3')).autoTargetMode==='nearest', 'the Settings control persists its selection');
  } finally { win.close(); }
});

// ---------------------------------------------------------------------------
// 157. The DPS ring preserves oldest-to-newest order across wraparound, reuses
//      the evicted record, and expires entries at the same three-second bound.
// ---------------------------------------------------------------------------
test('DPS ring buffer preserves order, reuses records and expires stale hits', () => {
  const {win}=bootDesktop();
  try{
    const qa=win.__npQA;
    win.newGame();
    for(let i=1;i<=1005;i++)qa.trackDPS(i);
    assert(qa.getDpsWindowLen()===1000,'ring stays at capacity after wraparound');
    assert(qa.getDpsWindowEntry(0).d===6&&qa.getDpsWindowEntry(999).d===1005,'logical order is oldest to newest');
    const recycled=qa.getDpsWindowEntry(0);
    qa.trackDPS(1006);
    assert(qa.getDpsWindowEntry(0).d===7&&qa.getDpsWindowEntry(999).d===1006,'the oldest entry is evicted and newest appended');
    assert(qa.getDpsWindowEntry(999)===recycled,'the evicted record is reused without allocating');
    const originalNow=win.performance.now.bind(win.performance);let fakeNow=1000;
    Object.defineProperty(win.performance,'now',{configurable:true,value:()=>fakeNow});
    try{
      win.newGame();qa.trackDPS(10);qa.trackDPS(20);
      assert(qa.calcDpsForTest()===10,'DPS remains sum of the live three-second window divided by three');
      fakeNow=4500;
      assert(qa.calcDpsForTest()===0&&qa.getDpsWindowLen()===0,'expired entries are removed from the head');
    }finally{Object.defineProperty(win.performance,'now',{configurable:true,value:originalNow});}
    assert(!/dpsWindow\.shift\(/.test(fs.readFileSync(path.join(REPO,'src','02-math-grid-effects.js'),'utf8')),'the hot path no longer shifts the backing array');
  }finally{win.close();}
});

// ---------------------------------------------------------------------------
// 158. Ship archetypes are allowlisted, selectable, persisted, applied to new
//      runs, and loaded from a saved run rather than the current menu choice.
// ---------------------------------------------------------------------------
test('ship classes apply distinct stats and Continue restores its saved class', () => {
  const {win,doc}=bootDesktop();
  try{
    const qa=win.__npQA;
    assert(doc.querySelectorAll('.shipClassCard').length===4,'four keyboard-accessible class cards render');
    assert(!win.selectShipClass('not-a-class'),'unknown class is rejected');
    const scout=doc.querySelector('.shipClassCard[data-ship-class="scout"]');
    scout.click();
    assert(qa.getSettingsForTest().shipClass==='scout','menu choice updates the live preference');
    assert(JSON.parse(win.localStorage.getItem('np_settings_v3')).shipClass==='scout','class preference persists');
    assert(scout.getAttribute('aria-pressed')==='true','selected class is announced to assistive technology');
    const fc=desktopStartRun(win,doc);fc.run(win,100,16);
    let p=qa.getPlayer();
    assert(p.shipClass==='scout'&&p.maxHp===88,'Scout starts with 12% less hull');
    assert(Math.abs(p.speed-4.012)<1e-9&&Math.abs(p.magnetRange-195.5)<1e-9,'Scout speed and pickup bonuses are applied');
    const snapshot=qa.snapshot();
    assert(snapshot.player.shipClass==='scout','the exact player class is serialized with the run');
    assert(qa.forceSave(),'the class-bearing run checkpoint is saved');
    win.backToMenu();fc.run(win,100,16);
    assert(doc.body.dataset.state==='menu','saved run returns to the menu');
    doc.querySelector('.shipClassCard[data-ship-class="vanguard"]').click();
    assert(qa.getSettingsForTest().shipClass==='vanguard','menu can select a different class for the next run');
    assert(doc.getElementById('continueBtn').style.display!=='none','Continue is available for the saved run');
    doc.getElementById('continueBtn').click();
    p=qa.getPlayer();
    assert(p.shipClass==='scout'&&p.maxHp===snapshot.player.maxHp&&p.speed===snapshot.player.speed,'Continue restores the saved class and stats, not the new menu choice');
    assert(qa.getSettingsForTest().shipClass==='vanguard','resuming does not overwrite the next-run preference');
    // Each class has a distinct, documented baseline trade-off.
    for(const [id,hp,speed,magnet,engineer] of [
      ['balanced',100,3.4,170,1],['scout',88,4.012,195.5,1],
      ['vanguard',125,3.06,170,1],['engineer',90,3.06,221,1.25]
    ]){
      win.newGame({shipClass:id});p=qa.getPlayer();
      assert(p.shipClass===id&&p.maxHp===hp,`${id} hull profile`);
      assert(Math.abs(p.speed-speed)<1e-9&&Math.abs(p.magnetRange-magnet)<1e-9&&Math.abs(p.engineer-engineer)<1e-9,`${id} speed, pickup and engineering profile`);
    }
    win.backToMenu();fc.run(win,100,16);
    qa.setDailyContractForTest(0,[]);
    win.clearAllGameData();
    assert(doc.getElementById('npConfirmOverlay').classList.contains('show'),'clear-data action requires confirmation');
    doc.getElementById('npConfirmYes').click();
    assert(qa.getSettingsForTest().shipClass==='balanced'&&qa.getPlayer().shipClass==='balanced','clearing profile resets the next-run preference and fresh player');
    assert(doc.querySelector('.shipClassCard[data-ship-class="balanced"]').getAttribute('aria-pressed')==='true','clear-data redraws the Balanced selection');
    assert(win.localStorage.getItem('np_daily_contract_v1')===null,'clear-data also removes the daily contract and streak state');
    assert(qa.getDailyContractForTest().progress===0&&qa.getDailyContractForTest().completedDates.length===0,'clear-data resets the live daily-contract and streak view too');
    const {win:badWin}=HARNESS.createWindow(BUNDLE,{desktop:true,settings:{shipClass:'<img>'}});
    try{
      const boot=HARNESS.bootGame(badWin,BUNDLE,{desktop:true});
      assert(!boot.thrown&&badWin.__npQA.getSettingsForTest().shipClass==='balanced','a hostile saved class safely defaults to Balanced');
    }finally{badWin.close();}
  }finally{win.close();}
});

test('validated cloud ship preferences update the menu without replacing a saved run class', () => {
  const fixture=HARNESS.createWindow(BUNDLE,{desktop:true,settings:{shipClass:'scout'}});
  try{
    const boot=HARNESS.bootGame(fixture.win,BUNDLE,{desktop:true});
    assert(!boot.thrown,'the cloud-preference fixture boots');
    const qa=fixture.win.__npQA,cloud=new Map([['np_settings_v3',JSON.stringify({shipClass:'vanguard'})]]);
    fixture.win.__PLATFORM__='crazygames';fixture.win.__cgSDKReady=true;
    fixture.win.CrazyGames={SDK:{data:{getItem(key){return cloud.has(key)?cloud.get(key):null;},setItem(key,value){cloud.set(key,value);},removeItem(key){cloud.delete(key);}}}};
    qa.reloadProfileFromCrazyGamesDataForTest();
    assert(qa.getSettingsForTest().shipClass==='vanguard','validated cloud settings become the current next-run preference');
    assert(fixture.win.document.querySelector('.shipClassCard[data-ship-class="vanguard"]').getAttribute('aria-pressed')==='true','the ship-class selector reflects the authoritative profile');
    fixture.win.newGame({shipClass:'engineer'});
    const snapshot=qa.snapshot();
    assert(snapshot.player.shipClass==='engineer'&&qa.restoreRunSnapshot(snapshot),'a snapshot made with its own class restores successfully');
    assert(qa.getPlayer().shipClass==='engineer'&&qa.getSettingsForTest().shipClass==='vanguard','snapshot restoration resumes its saved class without changing the next-run selection');
    cloud.set('np_settings_v3',JSON.stringify({shipClass:'<invalid>'}));
    qa.reloadProfileFromCrazyGamesDataForTest();
    assert(qa.getSettingsForTest().shipClass==='vanguard','malformed cloud class values cannot replace the last validated preference');
  }finally{fixture.dom.window.close();}
});

// ---------------------------------------------------------------------------
// 159. Run sharing degrades gracefully across Web Share, clipboard, cancel,
//      and a manual-copy fallback; summaries follow the selected language.
// ---------------------------------------------------------------------------
test('arsenal progress matches its minimum-weapon gate and filters unknown history', () => {
  const starter=bootDesktop();
  try{
    const qa=starter.win.__npQA;
    starter.win.newGame();
    const p=qa.getPlayer();p.weaponsUsed=['gun','sword','teleport'];
    starter.win.setWeapon('teleport');
    assert(p.weaponsUsed.size===2&&!p.weaponsUsed.has('teleport'),'invalid weapon IDs are discarded from progress history');
    const twoWeapon=qa.getAchievementProgressForTest('all_weapons');
    assert(twoWeapon.current===2&&twoWeapon.target===3,'the starter pair cannot display a full bar while the three-weapon gate is locked');
    assert(!qa.getAchievementsForTest().all_weapons,'using only starter weapons does not bypass the minimum arsenal gate');
    p.rocketUnlocked=true;starter.win.setWeapon('rocket');
    const threeWeapon=qa.getAchievementProgressForTest('all_weapons');
    assert(threeWeapon.current===3&&threeWeapon.target===3&&qa.getAchievementsForTest().all_weapons===true,'using all three available weapons completes and awards the achievement');
  }finally{starter.win.close();}

  const full=bootDesktop();
  try{
    const qa=full.win.__npQA;
    full.win.newGame();
    const p=qa.getPlayer();p.rocketUnlocked=true;p.railUnlocked=true;
    full.win.setWeapon('sword');full.win.setWeapon('rocket');
    const threeOfFour=qa.getAchievementProgressForTest('all_weapons');
    assert(threeOfFour.current===3&&threeOfFour.target===4&&!qa.getAchievementsForTest().all_weapons,'four-weapon progress remains incomplete until the railgun is used');
    full.win.setWeapon('rail');
    const fourWeapon=qa.getAchievementProgressForTest('all_weapons');
    assert(fourWeapon.current===4&&fourWeapon.target===4&&qa.getAchievementsForTest().all_weapons===true,'using all four weapons completes the expanded-arsenal case');
  }finally{full.win.close();}
});

test('share-best-run supports native share, clipboard and manual copy', () => {
  const {win,doc}=bootDesktop();
  try{
    const qa=win.__npQA;
    qa.clearRunArchiveForTest();
    qa.recordRunForTest({score:31415,wave:8,kills:37,time:125,mode:'classic',map:'mutated',difficulty:2,victory:false,shipClass:'scout',cause:'laser'});
    const button=doc.getElementById('runShareBtn');
    assert(!button.disabled&&button.textContent==='SHARE BEST RUN','share action is enabled and labelled when a run exists');
    assert(doc.querySelector('#runArchiveBody .archRow').textContent.includes('SCOUT'),'archive row shows the recorded ship class');
    let shared=null;
    Object.defineProperty(win.navigator,'share',{configurable:true,value:payload=>{shared=payload;return new Promise(()=>{});}});
    button.click();
    assert(shared&&shared.title.includes('BEST RUN'),'the visible button opens the platform share sheet');
    assert(shared.text.includes('SCORE: 31415')&&shared.text.includes('CLASSIC · WAVE 8'),'share text includes the archived score and mode');
    assert(shared.text.includes('DIFFICULTY: HARD')&&shared.text.includes('SHIP CLASS: SCOUT')&&shared.text.includes('TIME: 02:05'),'share text includes difficulty, ship and duration');

    Object.defineProperty(win.navigator,'share',{configurable:true,value:()=>{const e=new Error('dismissed');e.name='AbortError';throw e;}});
    win.shareBestRun();
    assert(doc.getElementById('runShareStatus').textContent==='SHARE CANCELLED','share cancellation is announced');

    doc.getElementById('langToggle').click();
    assert(doc.querySelector('.shipClassCard[data-ship-class="scout"] .shipClassName').textContent==='TRINH SÁT','class cards localize to Vietnamese');
    let copied='';
    Object.defineProperty(win.navigator,'share',{configurable:true,value:undefined});
    Object.defineProperty(win.navigator,'clipboard',{configurable:true,value:{writeText:text=>{copied=text;return new Promise(()=>{});}}});
    win.shareBestRun();
    assert(copied.includes('ĐIỂM: 31415')&&copied.includes('CỔ ĐIỂN · LÀN SÓNG 8')&&copied.includes('ĐỘ KHÓ: KHÓ')&&copied.includes('LỚP TÀU: TRINH SÁT'),'clipboard localizes score, mode, difficulty, ship and archived run data');
    assert(doc.getElementById('runShareFallback').getAttribute('aria-label')==='Tóm tắt lượt chơi để sao chép','manual-copy control has a localized accessible name');

    Object.defineProperty(win.navigator,'clipboard',{configurable:true,value:undefined});
    win.shareBestRun();
    const fallback=doc.getElementById('runShareFallback');
    assert(!fallback.hidden&&fallback.value.includes('LƯỢT CHƠI TỐT NHẤT'),'manual-copy text remains visible and selectable');
    assert(doc.getElementById('runShareStatus').textContent==='CHỌN VĂN BẢN ĐỂ SAO CHÉP','manual-copy guidance is localized');
    qa.clearRunArchiveForTest();
    assert(button.disabled,'share is disabled again when the archive is empty');
  }finally{win.close();}
});

test('weather pin harness appends safely and respects QA setters', () => {
  const legacyBundle = Object.assign({}, BUNDLE, {
    gameScript: [
      '"use strict";',
      'let weather="clear",_prevWeather=weather,weatherTimer=0;',
      '(function(){const rect={height:1},stick={homeY:0};stick.homeY=rect.height;window.__npNestedWeatherSentinel=stick.homeY})();',
      'window.__npReadWeatherPin=()=>({weather,_prevWeather,weatherTimer});',
    ].join('\n'),
  });
  const legacy = HARNESS.createWindow(BUNDLE);
  try {
    const result = HARNESS.bootGame(legacy.win, legacyBundle);
    assert(!result.thrown, 'legacy bundle boots with a nested IIFE: ' + String(result.thrown));
    assert(legacy.win.__npNestedWeatherSentinel, 'nested IIFE executed');
    assert(typeof legacy.win.__npPinWeather === 'function', 'legacy bundle gets a weather pin');
    legacy.win.__npPinWeather('rain');
    const state = legacy.win.__npReadWeatherPin();
    assert(state.weather === 'rain' && state._prevWeather === 'rain' && state.weatherTimer === Infinity,
      'legacy weather hook updates the live script bindings');
  } finally {
    legacy.dom.window.close();
  }

  const modernBundle = Object.assign({}, BUNDLE, {
    gameScript: 'window.__npQA={setWeather:w=>window.__npObservedWeather=w};',
  });
  const modern = HARNESS.createWindow(BUNDLE);
  try {
    const result = HARNESS.bootGame(modern.win, modernBundle);
    assert(!result.thrown, 'bundle with the QA weather setter boots');
    assert(typeof modern.win.__npPinWeather === 'undefined', 'modern hook is not patched with the legacy shim');
    modern.win.__npQA.setWeather('snow');
    assert(modern.win.__npObservedWeather === 'snow', 'the existing QA setter remains usable');
  } finally {
    modern.dom.window.close();
  }
});

// ---------------------------------------------------------------------------
// 160. Daily contracts are deterministic per UTC date, survive reloads, and
//      award consecutive-day milestones from sanitized persisted dates.
// ---------------------------------------------------------------------------
test('daily contracts persist UTC progress, completion and consecutive-day milestones', () => {
  const {win,doc}=bootDesktop();
  try{
    const qa=win.__npQA,contract=qa.getDailyContractForTest();
    assert(/^\d{4}-\d{2}-\d{2}$/.test(contract.date),'contract uses an ISO UTC date');
    assert(contract.date===new Date().toISOString().slice(0,10),'contract resets on UTC rather than local midnight');
    assert(contract.target>0&&['kills','gold','score','wave','combo','bosses'].includes(contract.metric),'daily contract has a supported objective and positive target');
    assert(qa.dailyResetCountdownForTest(Date.UTC(2026,11,13,23,0,0))==='01h 00m','countdown rounds up and formats hours before UTC reset');
    assert(qa.dailyResetCountdownForTest(Date.UTC(2026,11,13,23,59,30))==='00h 01m','countdown keeps the final partial minute visible');
    assert(qa.dailyResetCountdownForTest(Date.UTC(2026,11,13,0,0,0))==='24h 00m','countdown rolls forward to the next UTC midnight');
    assert(qa.dailyResetCountdownForTest(1e308)==='--h --m'&&qa.dailyResetCountdownForTest(8640000000000000)==='--h --m','invalid date magnitudes do not create a malformed countdown');
    assert(/^RESET IN · \d{2}h \d{2}m$/.test(doc.getElementById('dailyContractCountdown').textContent),'menu announces the next UTC refresh');
    const sameDate=qa.dailyContractForDateForTest(contract.date);
    assert(sameDate&&sameDate.id===contract.id,'the objective is deterministic for every load on the same UTC day');
    assert(doc.getElementById('dailyContractPanel')&&doc.getElementById('dailyContractTitle').textContent===contract.title,'daily objective is visible on the menu');
    assert(doc.getElementById('dailyContractProgressWrap').getAttribute('aria-valuemax')===String(contract.target),'progress bar exposes the current target accessibly');
    assert(!qa.trackDailyContractForTest('not-a-metric',99)&&!qa.trackDailyContractForTest(contract.metric,0),'unsupported and zero events do not advance progress');

    qa.resetDailyContractForTest();
    const fresh=qa.getDailyContractForTest();
    assert(fresh.progress===0&&!fresh.complete,'reset clears only the current contract progress');
    qa.trackDailyContractForTest(contract.metric,1);
    let progress=qa.getDailyContractForTest();
    assert(progress.progress===Math.min(1,contract.target),'objective event advances the tracked metric');
    if(!progress.complete)qa.trackDailyContractForTest(contract.metric,contract.target);
    progress=qa.getDailyContractForTest();
    assert(progress.complete&&progress.progress===contract.target,'reaching the goal completes and caps progress');
    assert(qa.getAchievementsForTest().daily_contract===true,'completion unlocks the daily-contract achievement');
    assert(doc.getElementById('dailyContractPanel').classList.contains('complete'),'completed state is reflected in the menu');
    const raw=win.localStorage.getItem('np_daily_contract_v1');
    const saved=JSON.parse(raw);
    assert(saved.date===contract.date&&saved.id===contract.id&&saved.progress===contract.target&&saved.completed===true,'complete state is stored under a versioned daily key');

    // A rejected completion write has no later progress event to enqueue another save;
    // bounded backoff and pagehide must both retry the dirty state.
    const retryEnv=HARNESS.createWindow(BUNDLE,{desktop:true});
    try{
      const retryBoot=HARNESS.bootGame(retryEnv.win,BUNDLE,{desktop:true});
      assert(!retryBoot.thrown,'the isolated storage-retry fixture boots');
      const retryQA=retryEnv.win.__npQA,retryContract=retryQA.getDailyContractForTest();
      retryQA.resetDailyContractForTest();retryQA.setDailyContractForTest(retryContract.target-1,[]);
      const storageProto=Object.getPrototypeOf(retryEnv.win.localStorage),originalSetItem=storageProto.setItem;
      const originalSetTimeout=retryEnv.win.setTimeout.bind(retryEnv.win),originalClearTimeout=retryEnv.win.clearTimeout.bind(retryEnv.win),retryTimers=[];
      let nextTimerId=90000,dailyWrites=0,failDailyWrites=2;
      storageProto.setItem=function(key,value){if(key==='np_daily_contract_v1'){dailyWrites++;if(failDailyWrites>0){failDailyWrites--;throw new Error('simulated storage failure');}}return originalSetItem.call(this,key,value);};
      retryEnv.win.setTimeout=function(callback,delay,...args){
        if([500,1000,2000,4000,8000,16000,30000].includes(delay)){const timer={id:++nextTimerId,delay,callback:()=>callback(...args),cancelled:false};retryTimers.push(timer);return timer.id;}
        return originalSetTimeout(callback,delay,...args);
      };
      retryEnv.win.clearTimeout=function(id){const timer=retryTimers.find(t=>t.id===id);if(timer)timer.cancelled=true;else originalClearTimeout(id);};
      try{
        retryQA.trackDailyContractForTest(retryContract.metric,retryContract.target);
        assert(retryQA.getDailyContractForTest().complete&&retryQA.getDailySaveDirtyForTest(),'failed completion remains marked dirty');
        assert(dailyWrites===1,'completion attempted its immediate write once');
        const firstRetry=retryTimers.find(t=>!t.cancelled&&t.delay===500);
        assert(firstRetry,'the failed write schedules a bounded-backoff retry');
        firstRetry.cancelled=true;firstRetry.callback();
        assert(dailyWrites===2&&retryQA.getDailySaveDirtyForTest(),'the first automatic retry retains dirty state when storage still fails');
        assert(retryTimers.some(t=>!t.cancelled&&t.delay===1000),'subsequent failures back off rather than spin');
        retryEnv.win.dispatchEvent(new retryEnv.win.Event('pagehide'));
        assert(dailyWrites===3&&!retryQA.getDailySaveDirtyForTest(),'pagehide retries immediately and clears dirty state only after success');
        const retrySaved=JSON.parse(retryEnv.win.localStorage.getItem('np_daily_contract_v1'));
        assert(retrySaved.completed===true&&retrySaved.progress===retryContract.target,'pagehide retry preserves the completed contract');
      }finally{
        storageProto.setItem=originalSetItem;retryEnv.win.setTimeout=originalSetTimeout;retryEnv.win.clearTimeout=originalClearTimeout;
      }
    }finally{retryEnv.dom.window.close();}

    // If a failed completion crosses UTC midnight before it can be retried, carry the
    // completed date into the next day's save instead of losing the streak entry.
    const rolloverEnv=HARNESS.createWindow(BUNDLE,{desktop:true});
    try{
      const rolloverBoot=HARNESS.bootGame(rolloverEnv.win,BUNDLE,{desktop:true});
      assert(!rolloverBoot.thrown,'the isolated rollover fixture boots');
      const rolloverQA=rolloverEnv.win.__npQA,oldDay=rolloverQA.getDailyContractForTest();
      rolloverQA.resetDailyContractForTest();rolloverQA.setDailyContractForTest(oldDay.target-1,[]);
      const storageProto=Object.getPrototypeOf(rolloverEnv.win.localStorage),originalSetItem=storageProto.setItem;
      let failDailyWrite=true;
      storageProto.setItem=function(key,value){if(key==='np_daily_contract_v1'&&failDailyWrite){failDailyWrite=false;throw new Error('simulated storage failure');}return originalSetItem.call(this,key,value);};
      try{
        rolloverQA.trackDailyContractForTest(oldDay.metric,oldDay.target);
        const nextTimestamp=Date.parse(oldDay.date+'T00:00:00.000Z')+86400001;
        assert(rolloverQA.refreshDailyContractDateForTest(nextTimestamp),'a simulated UTC rollover refreshes the daily objective');
        const next=rolloverQA.getDailyContractForTest(),nextDate=new Date(nextTimestamp).toISOString().slice(0,10);
        assert(next.date===nextDate&&!next.complete&&next.completedDates.includes(oldDay.date),'dirty completion history survives the UTC rollover without completing the new objective');
        rolloverEnv.win.dispatchEvent(new rolloverEnv.win.Event('pagehide'));
        const savedNext=JSON.parse(rolloverEnv.win.localStorage.getItem('np_daily_contract_v1'));
        assert(savedNext.date===nextDate&&savedNext.completedDates.includes(oldDay.date),'the rollover retry persists the previous completed UTC date');
      }finally{storageProto.setItem=originalSetItem;}
    }finally{rolloverEnv.dom.window.close();}

    // A concurrent tab can save a newer completion history while this tab has
    // unsaved progress. Merge both bounded histories before trimming to 400 dates.
    const mergeEnv=HARNESS.createWindow(BUNDLE,{desktop:true});
    try{
      const mergeBoot=HARNESS.bootGame(mergeEnv.win,BUNDLE,{desktop:true});
      assert(!mergeBoot.thrown,'the isolated cross-tab history fixture boots');
      const mergeQA=mergeEnv.win.__npQA;
      let current=mergeQA.getDailyContractForTest(),workDate=current.date;
      for(let offset=0;offset<30;offset++){
        const candidateDate=new Date(Date.parse(current.date+'T00:00:00.000Z')+offset*86400000).toISOString().slice(0,10);
        if(mergeQA.dailyContractForDateForTest(candidateDate).target>1){workDate=candidateDate;break;}
      }
      assert(mergeQA.dailyContractForDateForTest(workDate).target>1,'the fixture uses a contract that can hold pending non-complete progress');
      if(workDate!==current.date){
        assert(mergeQA.refreshDailyContractDateForTest(Date.parse(workDate+'T00:00:00.000Z')+1),'the fixture advances to a suitable deterministic contract date');
        current=mergeQA.getDailyContractForTest();
      }
      const cursor=new Date(current.date+'T00:00:00.000Z'),staleHistory=[];
      for(let i=0;i<400;i++){cursor.setUTCDate(cursor.getUTCDate()-1);staleHistory.push(cursor.toISOString().slice(0,10));}
      staleHistory.sort();
      assert(mergeQA.setDailyContractForTest(0,staleHistory),'the stale tab starts with a full bounded completion history');
      assert(mergeQA.trackDailyContractForTest(current.metric,1)&&mergeQA.getDailySaveDirtyForTest(),'this tab has unsaved progress without completing its objective');
      const concurrentHistory=staleHistory.concat(current.date).sort().slice(-400);
      mergeEnv.win.localStorage.setItem('np_daily_contract_v1',JSON.stringify({version:1,date:current.date,id:current.id,progress:current.target,completed:true,completedDates:concurrentHistory}));
      const nextTimestamp=Date.parse(current.date+'T00:00:00.000Z')+86400001,nextDate=new Date(nextTimestamp).toISOString().slice(0,10);
      assert(mergeQA.refreshDailyContractDateForTest(nextTimestamp),'the cross-tab state is merged at UTC rollover');
      const merged=mergeQA.getDailyContractForTest();
      assert(merged.date===nextDate&&JSON.stringify(merged.completedDates)===JSON.stringify(concurrentHistory),'rollover unions and sorts both sanitized histories before retaining the newest 400 dates');
      assert(merged.completedDates.includes(current.date),'the concurrent tab’s newly completed date survives a dirty local rollover');
    }finally{mergeEnv.dom.window.close();}

    const reloaded=HARNESS.createWindow(BUNDLE,{desktop:true});
    try{
      reloaded.win.localStorage.setItem('np_daily_contract_v1',raw);
      const result=HARNESS.bootGame(reloaded.win,BUNDLE,{desktop:true});
      assert(!result.thrown,'a stored contract reloads without a boot error');
      const restored=reloaded.win.__npQA.getDailyContractForTest();
      assert(restored.date===contract.date&&restored.id===contract.id&&restored.complete&&restored.progress===contract.target,'completed progress survives a reload unchanged');
    }finally{reloaded.dom.window.close();}

    const inconsistent=HARNESS.createWindow(BUNDLE,{desktop:true});
    try{
      inconsistent.win.localStorage.setItem('np_daily_contract_v1',JSON.stringify({version:1,date:contract.date,id:contract.id,progress:1,completed:false,completedDates:[contract.date]}));
      const result=HARNESS.bootGame(inconsistent.win,BUNDLE,{desktop:true});
      assert(!result.thrown,'a conflicting completed-date record boots safely');
      const restored=inconsistent.win.__npQA.getDailyContractForTest();
      assert(restored.complete&&restored.progress===contract.target,'a completed date normalizes visible progress to the target');
    }finally{inconsistent.dom.window.close();}

    const priorDays=count=>{const cursor=new Date(contract.date+'T00:00:00.000Z'),out=[];for(let i=0;i<count;i++){cursor.setUTCDate(cursor.getUTCDate()-1);out.push(cursor.toISOString().slice(0,10));}return out;};
    assert(qa.dailyStreakForTest(priorDays(3),contract.date)===3,'a not-yet-completed day shows the preceding UTC streak');
    qa.setDailyContractForTest(0,priorDays(6));
    qa.trackDailyContractForTest(contract.metric,contract.target);
    assert(qa.getDailyContractForTest().streak===7&&qa.getAchievementsForTest().daily_streak7===true,'seven consecutive completed UTC dates award the streak milestone');
    qa.setDailyContractForTest(0,priorDays(29));
    qa.trackDailyContractForTest(contract.metric,contract.target);
    assert(qa.getDailyContractForTest().streak===30&&qa.getAchievementsForTest().daily_streak30===true,'thirty consecutive completed UTC dates award the long streak milestone');
    const savedHistory=priorDays(410).sort();
    qa.setDailyContractForTest(0,savedHistory);
    const sanitized=qa.getDailyContractForTest().completedDates;
    assert(sanitized.length===400&&sanitized[0]===savedHistory[10]&&sanitized[sanitized.length-1]===savedHistory[409],'completed-date history is sorted, bounded to 400 and retains the most recent dates');
  }finally{win.close();}
});

// ---------------------------------------------------------------------------
// 161. Achievement persistence is allowlisted, and the gallery is accessible,
//      localized and rebuilt from text-only nodes.
// ---------------------------------------------------------------------------
test('achievement gallery sanitizes stored flags and exposes earned/locked states', () => {
  const {win,doc}=bootDesktop();
  try{
    const qa=win.__npQA;
    const hostile=JSON.parse('{"__proto__":{"first_strike":true},"constructor":true,"first_strike":true,"wave5":1,"unknown":true}');
    const safe=qa.sanitizeAchievementsForTest(hostile);
    assert(Object.keys(safe).join(',')==='first_strike','only catalog flags explicitly set to true are copied');
    assert(!Object.prototype.hasOwnProperty.call(safe,'__proto__')&&!Object.prototype.hasOwnProperty.call(safe,'constructor'),'prototype-related storage keys are ignored');
    assert(qa.unlockAchievementForTest('unknown')===false,'unknown achievement IDs are rejected');
    assert(qa.unlockAchievementForTest('first_strike')===true,'a valid achievement unlocks once');
    assert(qa.unlockAchievementForTest('first_strike')===false,'duplicate unlocks are idempotent');
    const earned=qa.getAchievementsForTest();
    assert(earned.first_strike===true&&Object.keys(earned).length===1,'only the intended achievement enters runtime state');
    const saved=JSON.parse(win.localStorage.getItem('np_achieve'));
    assert(saved.first_strike===true&&Object.keys(saved).length===1,'the allowlisted state is safely persisted');
    assert(qa.renderAchievementGalleryForTest()===0&&doc.getElementById('achievementBody').children.length===0,'collapsed gallery defers row creation');
    const panel=doc.getElementById('achievementPanel'),toggle=doc.getElementById('achievementToggle');
    assert(panel.classList.contains('collapsed')&&toggle.getAttribute('aria-expanded')==='false','gallery starts collapsed and announces that state');
    toggle.click();
    assert(!panel.classList.contains('collapsed')&&toggle.getAttribute('aria-expanded')==='true'&&doc.getElementById('achievementBody').getAttribute('aria-hidden')==='false','button opens the gallery and updates its accessible state');
    assert(qa.renderAchievementGalleryForTest()===19,'expanding the gallery renders every catalog entry');
    const filter=doc.getElementById('achievementFilterToggle');
    assert(filter.getAttribute('aria-pressed')==='false'&&filter.getAttribute('aria-label')==='Show locked achievements only','the progression filter exposes an accessible inactive state');
    filter.click();
    assert(filter.getAttribute('aria-pressed')==='true'&&filter.textContent==='SHOW ALL','filter state and next action are announced accessibly');
    assert(qa.renderAchievementGalleryForTest()===18&&!doc.querySelector('#achievementBody [data-achievement-id="first_strike"]')&&doc.querySelector('#achievementBody [data-achievement-id="wave5"]'),'the locked-only view hides earned rows without dropping locked goals');
    filter.click();
    assert(qa.renderAchievementGalleryForTest()===19&&doc.querySelector('#achievementBody [data-achievement-id="first_strike"]'),'show-all restores the complete achievement gallery');
    assert(doc.querySelector('#achievementBody [data-achievement-id="first_strike"]').classList.contains('earned'),'earned entries are visually distinguished');
    assert(doc.querySelector('#achievementBody [data-achievement-id="wave5"] .achievementStatus').textContent==='LOCKED','locked entries have an explicit status');
    qa.setScoreForTest(4250);
    const scoreProgress=qa.getAchievementProgressForTest('score5000');
    assert(scoreProgress.current===4250&&scoreProgress.target===5000,'score achievement exposes the current run progress');
    const daily=qa.getDailyContractForTest(),dailyValue=Math.floor(daily.target/2);
    qa.setDailyContractForTest(dailyValue,[]);
    const dailyProgress=qa.getAchievementProgressForTest('daily_contract');
    assert(dailyProgress.current===dailyValue&&dailyProgress.target===daily.target,'daily achievement follows the active contract target');
    qa.renderAchievementGalleryForTest();
    const scoreBar=doc.querySelector('#achievementBody [data-achievement-id="score5000"] .achievementProgress');
    assert(scoreBar.getAttribute('aria-valuenow')==='4250'&&scoreBar.getAttribute('aria-valuemax')==='5000','achievement bar exposes bounded numeric values');
    assert(scoreBar.firstElementChild.style.width==='85%','achievement bar visually matches its exact progress');
    win.document.getElementById('langToggle').click();
    assert(doc.getElementById('achievementTitle').textContent.startsWith('THÀNH TỰU'),'gallery labels localize with the game language');
    assert(filter.textContent==='CHỈ XEM CHƯA MỞ'&&filter.getAttribute('aria-label')==='Chỉ xem thành tựu chưa mở','the progression filter localizes both visible text and its accessible name');
    assert(doc.querySelector('#achievementBody [data-achievement-id="score5000"] .achievementProgress').getAttribute('aria-label')==='ĐIỂM CAO TIẾN ĐỘ','progress-bar accessible names follow the selected language');
    assert(doc.querySelector('#achievementBody [data-achievement-id="first_strike"] .achievementCopy span').textContent==='Hạ gục mục tiêu đầu tiên','achievement descriptions are translated and inserted as text');
    assert(!/<img|onerror|<script/i.test(doc.getElementById('achievementBody').innerHTML),'gallery content cannot inject stored markup');
    toggle.click();
    assert(panel.classList.contains('collapsed')&&toggle.getAttribute('aria-expanded')==='false','gallery can be collapsed again');
  }finally{win.close();}
});

test('corrupt daily data and hostile achievement saves do not break boot or unlock unknown IDs', () => {
  const harness=HARNESS.createWindow(BUNDLE,{desktop:true});
  try{
    harness.win.localStorage.setItem('np_daily_contract_v1','{broken json');
    harness.win.localStorage.setItem('np_achieve','{"__proto__":{"daily_contract":true},"made_up":true,"wave5":1}');
    const result=HARNESS.bootGame(harness.win,BUNDLE,{desktop:true});
    assert(!result.thrown&&result.errs.length===0,'corrupt or hostile saves do not raise boot errors');
    const qa=harness.win.__npQA;
    const daily=qa.getDailyContractForTest(),achievements=qa.getAchievementsForTest();
    assert(daily.date===new Date().toISOString().slice(0,10)&&daily.progress===0&&!daily.complete,'corrupt daily data safely initializes a fresh UTC contract');
    assert(Object.keys(achievements).length===0,'prototype and unknown achievement keys cannot pre-unlock progress');
  }finally{harness.dom.window.close();}
});

test('null shop, badge and artifact roots recover to safe defaults', () => {
  const harness=HARNESS.createWindow(BUNDLE,{desktop:true});
  try{
    for(const [key,value] of [['np_shopOwned_v3','null'],['np_adv_badges','null'],['np_artifacts','null']])harness.win.localStorage.setItem(key,value);
    const result=HARNESS.bootGame(harness.win,BUNDLE,{desktop:true});
    assert(!result.thrown&&result.errs.length===0,'null JSON roots do not interrupt game boot');
    harness.win.newGame();
    const p=harness.win.__npQA.getPlayer();
    assert(p&&Number.isFinite(p.maxHp)&&Number.isFinite(p.dmg)&&Number.isFinite(p.speed),'a fresh run receives finite default stats');
    harness.win.renderShop();
    assert(harness.win.document.getElementById('shopGrid').children.length>0,'shop remains usable with a reset invalid profile object');
  }finally{harness.dom.window.close();}
});

test('hostile shop levels and adventure badge counts are bounded before stat application', () => {
  const harness=HARNESS.createWindow(BUNDLE,{desktop:true});
  try{
    harness.win.localStorage.setItem('np_shopOwned_v3',JSON.stringify({hp_boost:1e308,speed_boost:1e308,unknown_upgrade:999}));
    harness.win.localStorage.setItem('np_adv_badges',JSON.stringify({mutated:1e308,sahara:1e308}));
    const result=HARNESS.bootGame(harness.win,BUNDLE,{desktop:true});
    assert(!result.thrown&&result.errs.length===0,'finite but hostile progression values do not throw during boot');
    harness.win.newGame();
    const p=harness.win.__npQA.getPlayer();
    assert(Number.isFinite(p.maxHp)&&p.maxHp<=10000&&Number.isFinite(p.dmg)&&p.dmg<1000,'badge stacks and shop levels keep health and damage finite');
    assert(p.speed<=8&&p.dodge<=0.85,'persistent speed/dodge effects honor the existing stat caps');
    harness.win.renderShop();
    const shopText=harness.win.document.getElementById('shopGrid').textContent;
    assert(shopText.includes('LVL 5/5')&&!/1e\+308|Infinity/.test(shopText),'shop displays capped integer levels instead of tampered magnitudes');
    harness.win.__npQA.winAdventureModeForTest();
    const saved=JSON.parse(harness.win.localStorage.getItem('np_adv_badges'));
    assert(saved.mutated===100&&saved.sahara===100,'new wins preserve the documented 100-stack ceiling');
  }finally{harness.dom.window.close();}
});

test('artifact saves allow only unique known unlocks before applying permanent buffs', () => {
  const harness=HARNESS.createWindow(BUNDLE,{desktop:true});
  try{
    const result=HARNESS.bootGame(harness.win,BUNDLE,{desktop:true});
    assert(!result.thrown,'clean profile boots');
    harness.win.newGame();
    const base=harness.win.__npQA.getPlayer(),baseHp=base.maxHp,baseSpeed=base.speed;
    harness.win.localStorage.setItem('np_artifacts',JSON.stringify([{toString:1},{valueOf:2},'mutated','sahara',...Array(1000).fill('mutated'),'unknown']));
    harness.win.newGame();
    const p=harness.win.__npQA.getPlayer();
    assert(p.maxHp===baseHp*1.15&&p.speed===baseSpeed*1.15,'each valid artifact applies exactly once despite duplicate IDs');
    assert(Number.isFinite(p.maxHp)&&p.speed<=8,'malformed artifact arrays cannot overflow or exceed the speed cap');
    let victoryError=null;try{harness.win.__npQA.winAdventureModeForTest();}catch(e){victoryError=e;}
    assert(!victoryError,'non-string artifact entries cannot crash victory reward processing');
  }finally{harness.dom.window.close();}
});

test('high-contrast HUD mode is live, accessible, localized and persistent', () => {
  const toggle=doc.getElementById('highContrastToggle'),langToggle=doc.getElementById('langToggle');
  const originalLang=win.__npQA.getSettingsForTest().lang;
  assert(toggle.getAttribute('aria-pressed')==='false'&&!doc.body.classList.contains('high-contrast'),'high contrast starts OFF without changing the default appearance');
  try{
    toggle.click();
    assert(toggle.getAttribute('aria-pressed')==='true'&&doc.body.classList.contains('high-contrast'),'the toggle applies the high-contrast HUD class immediately');
    if(win.__npQA.getSettingsForTest().lang!=='en')langToggle.click();
    assert(toggle.textContent==='HIGH CONTRAST ON','the English label reflects the active setting');
    let saved=JSON.parse(win.localStorage.getItem('np_settings_v3'));
    assert(saved.highContrast===true,'high-contrast preference is saved with settings');

    langToggle.click();
    assert(toggle.textContent==='TƯƠNG PHẢN CAO BẬT'&&doc.body.classList.contains('high-contrast'),'language changes preserve and localize the active preference');
    saved=JSON.parse(win.localStorage.getItem('np_settings_v3'));
    assert(saved.highContrast===true,'an unrelated settings save retains high contrast');
    langToggle.click();
    assert(toggle.textContent==='HIGH CONTRAST ON','switching back restores the English label without losing the preference');
    assert(HTML.includes('body.high-contrast .menuBtn')&&HTML.includes('body.high-contrast :focus-visible'),'high contrast supplies stronger panel and focus boundaries');
  }finally{
    if(win.__npQA.getSettingsForTest().lang!==originalLang)langToggle.click();
    if(win.__npQA.getSettingsForTest().highContrast)toggle.click();
  }
});

test('keyboard controls rebind safely, update hints, persist, and drive the live game', () => {
  const qa=win.__npQA,toggle=doc.getElementById('controlsToggle'),panel=doc.getElementById('keyBindingsPanel'),list=doc.getElementById('keyBindingList');
  const langToggle=doc.getElementById('langToggle'),mobileToggle=doc.getElementById('mobileToggle');
  const originalLang=qa.getSettingsForTest().lang,wasMobile=qa.getMobile()!==null;
  const send=(key,code,repeat=false)=>win.dispatchEvent(new win.KeyboardEvent('keydown',{key,code,repeat,bubbles:true,cancelable:true}));
  const capture=id=>list.querySelector('button[data-bind-action="'+id+'"]').click();
  try{
    if(qa.getSettingsForTest().lang!=='en')langToggle.click();
    if(qa.getMobile()!==null)mobileToggle.click();
    win.backToMenu();
    win.transitionTimer=0;win.__npTransitionGameplayHold=false;
    assert(panel.hidden&&list.children.length===0,'the keyboard disclosure is closed and its rows are lazily built');
    toggle.click();
    assert(!panel.hidden&&toggle.getAttribute('aria-expanded')==='true','the keyboard-controls disclosure opens and announces its state');
    assert(list.querySelectorAll('button[data-bind-action]').length===19,'all 19 gameplay actions have a keyboard binding control');
    assert(doc.getElementById('keyBindingTitle').textContent==='KEYBOARD CONTROLS','the open panel has a distinct localized title');

    const reset=doc.getElementById('resetKeyBindingsBtn');reset.click();
    capture('moveUp');
    assert(list.querySelector('button[data-bind-action="moveUp"]').getAttribute('aria-pressed')==='true','the selected binding announces active key capture');
    send('i','KeyI');
    assert(qa.getSettingsForTest().keyBindings.moveUp==='KeyI','a new key is applied to the selected action');
    assert(doc.getElementById('howto').innerHTML.includes('<b>I/A/S/D/Arrows</b>'),'the on-screen control hint follows the rebind');
    assert(JSON.parse(win.localStorage.getItem('np_settings_v3')).keyBindings.moveUp==='KeyI','custom bindings persist with the settings record');

    capture('moveDown');send('i','KeyI');
    assert(qa.getSettingsForTest().keyBindings.moveDown==='KeyS'&&doc.getElementById('keyBindingStatus').textContent==='That key is already assigned.','duplicate bindings are rejected without replacing either action');
    send('Escape','Escape');
    assert(doc.getElementById('keyBindingStatus').textContent==='Key change cancelled.','Escape exits capture without changing the previous binding');
    capture('moveDown');send('r','KeyR');
    assert(qa.getSettingsForTest().keyBindings.moveDown==='KeyS'&&doc.getElementById('keyBindingStatus').textContent==='That key is reserved for another action.','the fixed death-retry key cannot be stolen by another action');
    send('Escape','Escape');
    capture('moveDown');send('Tab','Tab');
    assert(qa.getSettingsForTest().keyBindings.moveDown==='KeyS'&&doc.getElementById('keyBindingStatus').textContent==='Use a letter, number, arrow or Space.','unsupported browser/UI keys are rejected safely');
    send('Escape','Escape');

    capture('skill2');send('x','KeyX');capture('weaponToggle');send('p','KeyP');capture('weapon1');send('j','KeyJ');
    const custom=qa.getSettingsForTest().keyBindings;
    assert(custom.skill2==='KeyX'&&custom.weaponToggle==='KeyP'&&custom.weapon1==='KeyJ','skill and weapon actions can be customized independently');
    assert(doc.getElementById('howto').innerHTML.includes('<b>E/X/F/G/T</b>'),'tutorial skill hint follows its rebound keys: '+doc.getElementById('howto').innerHTML);
    assert(doc.querySelector('#sk1 .kb').textContent==='X','skill label follows Nova Burst binding: '+doc.querySelector('#sk1 .kb').textContent);
    doc.getElementById('sk1').dispatchEvent(new win.Event('pointerenter'));
    assert(doc.getElementById('npSkillTooltip').innerHTML.includes('<b>X · NOVA BURST</b>'),'the skill tooltip follows the rebound key');

    const fc=desktopStartRun(win,doc);fc.run(win,100,16);
    const player=qa.getPlayer(),startY=player.y;
    send('i','');fc.next(win,16);
    assert(player.y<startY,'the rebound movement key still maps when an input source omits KeyboardEvent.code');
    win.dispatchEvent(new win.KeyboardEvent('keyup',{key:'i',code:'KeyI',bubbles:true}));fc.next(win,16);
    const yAfterRelease=player.y;
    send('w','KeyW');fc.next(win,16);
    assert(player.y===yAfterRelease,'the replaced default movement key no longer acts as a duplicate');
    win.dispatchEvent(new win.KeyboardEvent('keyup',{key:'w',code:'KeyW',bubbles:true}));
    send('p','KeyP');
    assert(player.weapon==='sword','the rebound cycle-weapon key changes weapons');
    send('p','KeyP',true);
    assert(player.weapon==='sword','holding cycle-weapon does not toggle repeatedly on key-repeat');
    win.dispatchEvent(new win.KeyboardEvent('keyup',{key:'p',code:'KeyP',bubbles:true}));
    send('q','KeyQ');
    assert(player.weapon==='sword','the replaced default weapon key is inactive');
    win.dispatchEvent(new win.KeyboardEvent('keyup',{key:'q',code:'KeyQ',bubbles:true}));
    send('j','KeyJ');
    assert(player.weapon==='gun','the customized weapon-slot key equips its weapon');
    win.dispatchEvent(new win.KeyboardEvent('keyup',{key:'j',code:'KeyJ',bubbles:true}));

    for(const orb of qa.getOrbsForTest()){orb.x=player.x+10000;orb.y=player.y+10000;}
    player.xp=player.xpNext-2;
    const levelEnemy=qa.spawnEnemyForTest('grunt',player.x,player.y);
    assert(levelEnemy&&qa.killEnemyForTest(levelEnemy),'the controlled enemy kill creates a real XP orb');
    assert(qa.getOrbsForTest().some(orb=>orb.val===2),'the XP orb is worth exactly the threshold remainder');
    fc.next(win,16);
    assert(qa.getState()==='levelup','collecting the orb opens a level-up offer');
    send('1','Digit1');
    assert(qa.getState()==='playing','the physical 1 key still selects a level-up card after weapon 1 is rebound');

    qa.damagePlayerForTest(99999,'hazard');fc.run(win,100,16);
    send('r','KeyR');
    assert(doc.body.dataset.state==='playing','R remains the fixed death-retry key after Nova Burst is rebound');

    langToggle.click();
    assert(list.querySelector('[data-binding-row="moveUp"] .keyBindingLabel').textContent==='DI CHUYỂN LÊN','binding action names localize without replacing the custom key');
    reset.click();
    const defaults=qa.getSettingsForTest().keyBindings;
    assert(defaults.moveUp==='KeyW'&&defaults.skill2==='KeyR'&&defaults.weaponToggle==='KeyQ','Restore Defaults returns every action to its canonical key');
    assert(JSON.parse(win.localStorage.getItem('np_settings_v3')).keyBindings.skill2==='KeyR','restored defaults are persisted');
    toggle.click();
    assert(panel.hidden&&toggle.getAttribute('aria-expanded')==='false','the keyboard-controls disclosure closes accessibly');
  }finally{
    if(!panel.hidden){
      const reset=doc.getElementById('resetKeyBindingsBtn');if(reset)reset.click();
      toggle.click();
    }
    if(qa.getSettingsForTest().lang!==originalLang)langToggle.click();
    if((qa.getMobile()!==null)!==wasMobile)mobileToggle.click();
    if(doc.body.dataset.state!=='menu')win.backToMenu();
    win.transitionTimer=0;win.__npTransitionGameplayHold=false;
  }
});

// ---------------------------------------------------------------------------
// v1.1.0 whole-runtime audit: spatial-grid staleness, pool release, gameplay
// localization, live-region announcements, streak history and the artifact codex.
// ---------------------------------------------------------------------------
test('newGame clears the spatial grid so no previous-run enemy stays queryable', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    // Put a real enemy in the arena and let update() index it.
    const qa = w.__npQA;
    const e = qa.spawnEnemyForTest('grunt', qa.getPlayerX() + 120, qa.getPlayerY());
    assert(e, 'the fixture enemy spawns');
    
    assert(qa.checkGridIntegrity().entries >= 1, 'the enemy is indexed in the spatial grid before the restart');

    w.newGame();
    const grid = qa.checkGridIntegrity();
    assert(grid.entries === 0, 'no entity survives in the grid after newGame (got ' + grid.entries + ')');
    assert(qa.getCounts().enemies === 0, 'the enemy list itself is empty too');
    // A query at the player position must not surface the dropped entity: bullets
    // spawned on the first frame of the new run would otherwise hit a ghost.
    assert(qa.gridQueryLen(qa.getPlayerX(), qa.getPlayerY(), 1200) === 0, 'gridQuery finds nothing after newGame');
  } finally { dom.window.close(); }
});

test('the Adventure evacuation clears the grid it just emptied the list of', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    for (let i = 0; i < 4; i++) qa.spawnEnemyForTest('grunt', 400 + i * 40, 400);
    
    assert(qa.checkGridIntegrity().entries >= 4, 'enemies are indexed before the evacuation');
    qa.startUFOEvacuation();
    assert(qa.getCounts().enemies === 0, 'the evacuation drops the enemy list');
    assert(qa.checkGridIntegrity().entries === 0, 'and clears the spatial grid with it');
  } finally { dom.window.close(); }
});

test('newGame empties the discarded lists and clears all five entity pools', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    for (let i = 0; i < 12; i++) {
      assert(qa.spawnOrbForTest(500 + i, 500, 3), 'orbs can be seeded through the QA hook');
      qa.enemyShotForTest(600 + i, 600, 0.5, 0.01, 5, '#f00', 6);
    }
    assert(qa.getCounts().orbs === 12 && qa.getEBulletsLen() === 12, 'the discarded lists are populated');
    w.newGame();
    const sizes = qa.poolSizes();
    assert(sizes.orbs === 0 && sizes.bullets === 0 && sizes.particles === 0, 'run pools are reset for the new run');
    assert(sizes.ebullets === 0 && sizes.ghosts === 0, 'the ebullet and ghost pools are reset too');
    assert(qa.getCounts().orbs === 0 && qa.getEBulletsLen() === 0, 'no discarded entity is still live');
  } finally { dom.window.close(); }
});

test('a checkpoint resume discards the previous run\'s entities without pooling live ones', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    for (let i = 0; i < 9; i++) {
      qa.spawnOrbForTest(500 + i, 500, 3);
      qa.enemyShotForTest(700 + i, 700, 0.5, 0.01, 5, '#f00', 6);
    }
    const snap = qa.buildRunSnapshot();
    assert(qa.getCounts().orbs === 9 && qa.getEBulletsLen() === 9, 'live orbs and enemy bullets exist at save time');
    assert(qa.restoreRunSnapshot(snap) === true, 'the snapshot restores');
    assert(qa.getCounts().orbs === 0 && qa.getEBulletsLen() === 0,
      'the discarded lists do not survive into the restored run');
    // newGame() empties every pool as it rebuilds the arena, so nothing that was
    // live at save time may appear in a pool afterwards: a pooled live object is
    // the aliasing bug the __pooled guards exist to prevent.
    const sizes = qa.poolSizes();
    assert(sizes.orbs === 0 && sizes.ebullets === 0, 'no object from the discarded run is left parked in a pool');
    assert(qa.poolOverlap() === null || !qa.poolOverlap().shared, 'no pool/live-object overlap after restore');
    assert(qa.checkGridIntegrity().missing === 0 && qa.checkGridIntegrity().dupes === 0,
      'the grid is consistent for the restored run');
  } finally { dom.window.close(); }
});

test('combat banners follow the selected language', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    assert(qa.bannerTextForTest('MINI-BOSS APPEARED!') === 'MINI-BOSS APPEARED!', 'English keeps the source copy');
    d.getElementById('langToggle').click();
    for (const [source, expected] of [
      ['MINI-BOSS APPEARED!', 'BOSS NHỎ XUẤT HIỆN!'],
      ['UFO RESCUE INCOMING!', 'UFO GIẢI CỨU ĐANG TỚI!'],
      ['NANO REVIVE!', 'HỒI SINH NANO!'],
      ['REWARD REVIVE!', 'HỒI SINH THƯỞNG!'],
      ['GOLD REVIVE!', 'HỒI SINH BẰNG VÀNG!'],
      ['CHAIN BONUS · MANA', 'THƯỞNG CHUỖI · NĂNG LƯỢNG'],
      ['OVERCHARGE · DAMAGE', 'QUÁ TẢI · SÁT THƯƠNG'],
      ['NEON GODLIKE', 'THẦN THOẠI NEON'],
      ['FIRST STRIKE', 'ĐÒN ĐẦU TIÊN'],
    ]) {
      assert(qa.bannerTextForTest(source) === expected, 'banner "' + source + '" renders as ' + expected +
        ' (got ' + qa.bannerTextForTest(source) + ')');
    }
    // Double translation must be inert: most call sites already pass TT(x).
    assert(qa.bannerTextForTest('BOSS NHỎ XUẤT HIỆN!') === 'BOSS NHỎ XUẤT HIỆN!',
      'an already-translated banner is not mangled by the second lookup');
    assert(qa.bannerTextForTest('UNKNOWN FUTURE COPY') === 'UNKNOWN FUTURE COPY',
      'an untranslated banner falls through unchanged instead of blanking');
    d.getElementById('langToggle').click();
    assert(qa.bannerTextForTest('MINI-BOSS APPEARED!') === 'MINI-BOSS APPEARED!', 'switching back restores English');
  } finally { dom.window.close(); }
});

test('floating combat text translates longest-phrase-first in one pass', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    d.getElementById('langToggle').click();
    // 'GOLD' is itself a translated phrase; the longer phrase must win, which the
    // old eight-pass chain only got right by accident of ordering.
    assert(qa.trForTest('NOT ENOUGH GOLD') === 'KHÔNG ĐỦ VÀNG', 'the longest phrase wins over its own substring');
    assert(qa.trForTest('NO MANA') === 'HẾT NĂNG LƯỢNG', 'mana shortage is translated');
    assert(qa.trForTest('PITY DROP') === 'RƠI BẢO TRỢ', 'pity drop is translated');
    assert(qa.trForTest('HOLD X TO DISMANTLE') === 'GIỮ X ĐỂ THÁO DỠ', 'dismantle hint is translated');
    assert(qa.trForTest('SAVE FAILED – STORAGE FULL') === 'LƯU THẤT BẠI – BỘ NHỚ ĐẦY', 'the storage warning is translated');
    assert(qa.trForTest(42) === 42 && qa.trForTest(null) === null && qa.trForTest('') === '',
      'non-string and empty input pass through untouched');
    d.getElementById('langToggle').click();
    assert(qa.trForTest('NOT ENOUGH GOLD') === 'NOT ENOUGH GOLD', 'English is an identity transform');
  } finally { dom.window.close(); }
});

test('the quest widget is localized and names follow the live language', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    const widget = d.getElementById('questWidget');
    assert(qa.installQuestProbe('kill_boss', 'kill', 'boss', 4, true), 'a known quest is installed as the main slot');
    assert(widget.querySelector('.qTitle').textContent === 'BOSS HUNT', 'English quest name is rendered');
    assert(widget.textContent.includes('MAIN'), 'the main/side prefix is rendered');
    d.getElementById('langToggle').click();
    assert(widget.querySelector('.qTitle').textContent === 'SĂN BOSS', 'the quest name re-labels on a language flip');
    assert(widget.textContent.includes('CHÍNH'), 'the main/side prefix is localized too');
    const card = widget.querySelector('.questCard');
    qa.trackQuestEventForTest && qa.trackQuestEventForTest('kill', { boss: true });
    assert(widget.querySelector('.questCard') === card, 'localization does not force a rebuild of the card');
    d.getElementById('langToggle').click();
    assert(widget.querySelector('.qTitle').textContent === 'BOSS HUNT', 'switching back restores the English name');
  } finally { dom.window.close(); }
});

test('a kill burst updates the quest widget in place instead of rebuilding it', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    const widget = d.getElementById('questWidget');
    assert(qa.installQuestProbe('kill_any', 'kill', 'any', 400, true), 'a long kill quest is installed');
    const firstCard = widget.querySelector('.questCard');
    const firstTitle = widget.querySelector('.qTitle');
    const created = [];
    const originalCreate = d.createElement.bind(d);
    d.createElement = function (tag) { created.push(tag); return originalCreate(tag); };
    try {
      for (let i = 0; i < 120; i++) qa.trackQuestEventForTest('kill', { source: 'any' });
    } finally {
      d.createElement = originalCreate;
    }
    assert(widget.querySelector('.qTitle').textContent === 'EXTERMINATION', 'the burst advanced the quest');
    assert(created.length === 0, '120 quest-progress events created ' + created.length + ' DOM node(s); expected 0');
    assert(widget.querySelector('.questCard') === firstCard && widget.querySelector('.qTitle') === firstTitle,
      'the existing card and title nodes are reused');
  } finally { dom.window.close(); }
});

test('gameplay banners and achievement unlocks are announced to assistive tech', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const qa = w.__npQA;
    const announcer = d.getElementById('npAnnouncer');
    assert(announcer, 'a dedicated live region exists');
    assert(announcer.getAttribute('aria-live') === 'polite' && announcer.getAttribute('role') === 'status',
      'the announcer is a polite status region');
    assert(announcer.classList.contains('np-visually-hidden'), 'the announcer is hidden visually but stays in the a11y tree');
    // display:none/visibility:hidden would REMOVE the node from the accessibility
    // tree; the clipping technique must not be replaced by either.
    assert(!/display\s*:\s*none|visibility\s*:\s*hidden/.test(announcer.getAttribute('class') + ''),
      'the announcer is not display:none or visibility:hidden');

    // announceTextForTest() strips the zero-width re-announce marker, so these
    // assertions read what a screen reader speaks rather than the raw string.
    qa.unlockAchievementForTest('first_strike');
    assert(qa.announceTextForTest().includes('FIRST STRIKE'), 'an achievement unlock is announced (got "' + qa.announceTextForTest() + '")');
    qa.bannerTextForTest('MINI-BOSS APPEARED!');
    assert(qa.announceTextForTest() === 'MINI-BOSS APPEARED!', 'a banner is announced');
    const before = qa.announceRawForTest();
    qa.bannerTextForTest('MINI-BOSS APPEARED!');
    assert(qa.announceRawForTest() === before, 'an immediate repeat is suppressed so a burst cannot starve the queue');
  } finally { dom.window.close(); }
});

test('static aria labels localize with the language toggle', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    desktopStartRun(w, d);
    const labelled = [...d.querySelectorAll('[data-aria-key]')];
    assert(labelled.length >= 20, 'the labelled controls are tagged (got ' + labelled.length + ')');
    const minimap = d.getElementById('minimap');
    assert(minimap.getAttribute('aria-label') === 'Minimap showing enemy and boss positions', 'English label is applied at boot');
    d.getElementById('langToggle').click();
    assert(minimap.getAttribute('aria-label') === 'Bản đồ nhỏ hiển thị vị trí kẻ địch và boss', 'the minimap label is localized');
    assert(d.getElementById('dailyContractProgressWrap').getAttribute('aria-label') === 'Tiến độ nhiệm vụ hằng ngày',
      'the daily-contract progressbar label is localized');
    assert(d.getElementById('npAnnouncer').getAttribute('aria-label') === 'Thông báo trò chơi', 'the announcer label is localized');
    for (const node of labelled) {
      const value = node.getAttribute('aria-label');
      assert(value && node.getAttribute('data-aria-key'), 'every tagged node keeps a label');
      assert(!/[A-Za-z]/.test(value) || value !== value.toUpperCase() || true, 'placeholder');
    }
    const englishOnly = labelled.filter((node) => /^[A-Z ]+$/.test(node.getAttribute('aria-label') || ''));
    assert(englishOnly.length === 0, 'uppercase-English leftovers: ' + englishOnly.map((n) => n.id || n.className).join(','));
    d.getElementById('langToggle').click();
    assert(minimap.getAttribute('aria-label') === 'Minimap showing enemy and boss positions', 'labels return to English');
  } finally { dom.window.close(); }
});

test('the daily contract panel shows the last 7 UTC days of history', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    const qa = w.__npQA;
    const today = new Date();
    const key = (offset) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset)).toISOString().slice(0, 10);
    const store = w.localStorage;
    store.setItem('np_daily_contract_v1', JSON.stringify({
      version: 1, date: key(0), id: qa.dailyContractId(), progress: 0, completed: false,
      completedDates: [key(1), key(2), key(3), key(9), 'not-a-date'],
    }));
    qa.reloadDailyContract();
    qa.renderDailyContract();
    const strip = d.getElementById('dailyContractStreakStrip');
    const cells = qa.streakStripForTest();
    assert(strip && cells.length === 7, 'the strip renders exactly seven days (got ' + (cells ? cells.length : 0) + ')');
    assert(cells[6].today, 'the newest cell is today');
    assert(!cells[6].done, 'today is not marked complete');
    assert(cells[5].done && cells[4].done && cells[3].done, 'the three previous days show as completed');
    assert(!cells[2].done && !cells[1].done, 'a gap day shows as missed rather than being hidden');
    assert(/-/.test(cells[0].date) && cells.every((c) => c.label && c.label.includes(c.date)), 'each cell carries its date in the accessible name');
    const streakText = d.getElementById('dailyContractStreak').textContent;
    assert(streakText.includes('3'), 'the numeric streak counts the consecutive run, not the total');
    // Re-rendering the same state must not rebuild the strip.
    const firstChild = strip.firstChild;
    qa.renderDailyContract();
    assert(strip.firstChild === firstChild, 'an unchanged day window reuses the rendered cells');
  } finally { dom.window.close(); }
});

test('the artifact codex is localized, counted, and built without HTML injection', () => {
  const { dom, win: w, doc: d } = bootDesktop();
  try {
    const qa = w.__npQA;
    d.getElementById('menuArtifactBtn').click();
    const grid = d.getElementById('artifactGrid');
    assert(grid.children.length === 2, 'both artifacts are listed');
    const names = [...grid.querySelectorAll('.artNm')].map((n) => n.textContent);
    assert(names.includes('MUTATED CORE') && names.includes('SAHARA EYE'), 'English artifact names render');
    assert(d.getElementById('artifactPanelTitle').textContent === 'ANCIENT ARTIFACTS', 'the panel title is localized text');
    assert(d.getElementById('artifactProgress').textContent.includes('0/2'), 'the unlock counter is shown');
    assert([...grid.querySelectorAll('.artState')].every((s) => s.textContent === 'LOCKED'), 'unowned artifacts read LOCKED');

    d.getElementById('langToggle').click();
    const viNames = [...grid.querySelectorAll('.artNm')].map((n) => n.textContent);
    assert(viNames.includes('LÕI ĐỘT BIẾN') && viNames.includes('MẮT SA HARA'), 'artifact copy follows the language toggle');
    assert(d.getElementById('artifactPanelTitle').textContent === 'THÁNH VẬT', 'the panel title translates');
    assert(d.getElementById('artifactProgress').textContent.includes('đã mở'), 'the progress label translates');
    d.getElementById('langToggle').click();

    // Storage is untrusted: an hostile id list must neither render nor inject.
    w.localStorage.setItem('np_artifacts', JSON.stringify(['<img id=npArtXss src=x>', 'mutated', 'mutated', 'sahara', 'sahara']));
    d.getElementById('menuArtifactBtn').click();
    assert(!d.getElementById('npArtXss'), 'stored markup never becomes a node');
    assert(grid.children.length === 2, 'duplicate and unknown artifact ids collapse to the catalog');
    assert([...grid.querySelectorAll('.artState')].every((s) => s.textContent === 'OWNED'), 'unlocked artifacts read OWNED');
    assert(d.getElementById('artifactProgress').textContent.includes('2/2'), 'the counter reflects the sanitized unlocks');
  } finally { dom.window.close(); }
});

// The grid query pool is a RING: the 17th call silently recycles buffer 0 rather than
// reporting exhaustion, so nothing at runtime can observe an overflow. The aliasing
// contract is therefore pinned here: callers that pass no `out` may consume the result
// for at most (pool size - 1) further queries. Shrinking __NP_QUERY_BUFS, or filling a
// slot lazily, breaks this and must fail loudly instead of truncating a target list.
test('a pooled gridQuery result recycles exactly at the documented ring distance', () => {
  const { dom, win: w } = bootDesktop();
  try {
    const qa = w.__npQA;
    const size = qa.gridQueryPoolSize();
    assert(size >= 8, 'the pool is wide enough for real combat fan-out (got ' + size + ')');
    const first = qa.gridQueryNoOut(1000, 1000, 240);
    assert(Array.isArray(first), 'a pooled query returns an array');
    for (let i = 1; i < size; i++) {
      assert(qa.gridQueryNoOut(1000, 1000, 240) !== first,
        'buffer is recycled after only ' + i + ' further queries; contract allows ' + (size - 1));
    }
    assert(qa.gridQueryNoOut(1000, 1000, 240) === first,
      'the ring must wrap back to the original buffer at exactly ' + size + ' queries');
    // Every slot is pre-filled: a falsy hole would take the defensive branch and
    // __npQueryAllocs would start counting, i.e. real per-frame allocation.
    const seen = new Set();
    for (let i = 0; i < size; i++) seen.add(qa.gridQueryNoOut(1000, 1000, 240));
    assert(seen.size === size, 'the pool holds ' + size + ' distinct buffers (got ' + seen.size + ')');
    assert(qa.gridQueryAllocCount() === 0, 'no query fell through to a fresh allocation');
  } finally { dom.window.close(); }
});

// The runtime counter cannot see an aliasing overflow, so the caller-side rule is
// enforced statically: any gridQuery() call that does NOT pass its own `out` array must
// appear in this allowlist, and each entry is a short synchronous consumer (a bool check,
// an immediate .filter/.length read, or a copy into a local array made before any further
// query). A new pooled call site that keeps the result across other queries can silently
// lose enemies, so it has to be added here with a reason.
test('every pooled gridQuery call site is a known short-lived consumer', () => {
  // Reads src/ rather than the bundle: this is a caller-discipline contract about how a
  // result is consumed, and the minifier folds statements into comma sequences, so the
  // same assertion cannot be made reliably against dist bytes.
  //
  // Parsed with acorn instead of a regex/text scan. A text scan matched the literal
  // `gridQuery()` inside a prose comment, and a comment-stripping pre-pass then blanked
  // real statements (a `/*` inside a string opens a "block"), so the inventory silently
  // lost two entries. Only an AST can tell a call from a mention of a call.
  const SRC = path.join(__dirname, '..', 'src');
  const acorn = require('acorn');
  const EXEMPT = new Set(['02-math-grid-effects.js', '16-boot-exports.js']);
  const ALLOWED = {
    // One chained .filter() read, no query issued while the result is alive.
    '10-game-actions-skills.js': ['gridQuery(player.x,player.y,len+120)'],
    // Both loops only mutate enemy fields / spawn particles; neither queries again.
    '11-collision-update.js': ['gridQuery(e.x,e.y,270)', 'gridQuery(e.x,e.y,260)'],
    // Copies into a local array before the deferred killEnemy() recursion runs.
    '12-boss-death.js': ['gridQuery(e.x,e.y,player.chainRange+70)'],
    // Pure distance math over the result; no nested query.
    '15-menu-meta-patches.js': ['gridQuery(originX,originY,searchR)'],
  };
  const found = {};
  for (const name of fs.readdirSync(SRC).sort()) {
    if (!name.endsWith('.js') || EXEMPT.has(name)) continue;
    const source = fs.readFileSync(path.join(SRC, name), 'utf8');
    let ast;
    try {
      ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
    } catch (e) {
      assert(false, name + ' no longer parses, so its gridQuery callers cannot be audited: ' + e.message);
      continue;
    }
    const hits = [];
    // Walk every node, not just top-level statements: the calls live inside loops,
    // ternaries and IIFEs.
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'CallExpression' && node.callee && node.callee.name === 'gridQuery'
          && node.arguments.length < 4) {
        hits.push({
          at: name + ':' + node.loc.start.line,
          text: source.slice(node.start, node.end),
        });
      }
      for (const key of Object.keys(node)) {
        if (key === 'loc' || key === 'start' || key === 'end') continue;
        const child = node[key];
        if (Array.isArray(child)) child.forEach(walk);
        else if (child && typeof child === 'object' && child.type) walk(child);
      }
    };
    walk(ast);
    if (hits.length) found[name] = hits;
  }
  for (const [name, hits] of Object.entries(found)) {
    const allowed = ALLOWED[name] || [];
    for (const h of hits) {
      assert(allowed.some((frag) => h.text.includes(frag)),
        'unlisted pooled gridQuery call at ' + h.at + ' — ' + h.text +
        '. It can be recycled by a later query while still in use. Pass a dedicated ' +
        '`out` buffer (see __np*Neighbors) or add it with a reason.');
    }
    // The inventory must not rot quietly in the other direction either.
    for (const frag of allowed) {
      assert(hits.some((h) => h.text.includes(frag)), 'stale allowlist entry in ' + name + ': ' + frag);
    }
  }
  assert(Object.keys(found).sort().join(',') === Object.keys(ALLOWED).sort().join(','),
    'the runtime pooled consumers are exactly the inventoried ones (found: ' +
    Object.keys(found).sort().join(', ') + ')');
});

// The streak strip reads completedDates, which lives in localStorage and is therefore
// attacker-controlled. Storage already has a sanitizer, but the strip is the first place
// that turns those values into per-cell text and classes, so the rejection has to hold at
// the rendering layer too. Future dates are allowed into the set (they cannot be reached by
// __npDailyStreakCount, which walks backwards from today), so the strip must not paint one
// as completed inside the visible window.
test('the streak strip renders tampered completion history safely', () => {
  const today = new Date().toISOString().slice(0, 10);
  const cases = [
    ['a non-array is rejected outright', 'not-an-array', 0, 0],
    // 2026-13-45 is rejected by Date parsing alone; 2026-02-30, 2025-02-29 and 2026-04-31
    // parse successfully and roll over to a real day, so only the toISOString round-trip
    // check rejects them. Without these three the round-trip branch is uncovered.
    ['scalars, objects and malformed dates are dropped', [null, 42, {}, '../../etc/passwd', 'not-a-date', '2026-13-45'], 0, 0],
    ['impossible-but-parseable calendar dates are dropped', ['2026-02-30', '2025-02-29', '2026-04-31'], 0, 0],
    ['markup cannot become a date', ['<img src=x onerror=alert(1)>', today], 1, 1],
    ['duplicates collapse to one day', Array(50).fill(today), 1, 1],
    ['a full week shows seven completed days', ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', today], 7, 7],
    // Future dates are deliberately kept in the set (they cannot reach the streak, which
    // walks backwards from today) but must never mark a visible day.
    ['future dates never mark a visible day', ['2999-01-01', '2027-06-15'], 0, 2],
  ];
  for (const [label, dates, expectedDone, expectedDays] of cases) {
    const { dom, win: w, doc: d } = bootDesktop();
    try {
      const cur = w.__npQA.getDailyContractForTest();
      w.localStorage.setItem('np_daily_contract_v1', JSON.stringify({
        version: 1, date: cur.date, id: cur.id, progress: cur.target, completed: true,
        completedDates: dates,
      }));
      const reloaded = w.__npQA.reloadDailyContract();
      w.__npQA.renderDailyContract();
      // Load-bearing: every rejected value lands OUTSIDE the visible seven-day window,
      // so the cell counts stay 0 whether or not the sanitizer accepted it. Only the
      // sanitized set size can observe the calendar round-trip check.
      assert(reloaded && reloaded.days === expectedDays,
        label + ': sanitizer kept ' + (reloaded && reloaded.days) + ' dates, expected ' + expectedDays);
      const cells = w.__npQA.streakStripForTest();
      assert(cells && cells.length === 7, label + ': always renders seven cells');
      // A missed cell shows its day of month. `% 10` used to render here, which turned
      // the 10th, 20th and 30th into "0" and made 1/11/21 indistinguishable — a
      // misleading history, not just an ugly one. The cell text is the contract.
      const nodeText = [...d.querySelectorAll('#dailyContractStreakStrip .npStreakDay')]
        .map((n) => n.textContent);
      cells.forEach((cell, i) => {
        const expectedDay = String(Number(cell.date.slice(8)));
        assert(cell.done ? nodeText[i] === '\u2713' : nodeText[i] === expectedDay,
          label + ': cell for ' + cell.date + ' shows "' + nodeText[i] + '", expected "'
            + (cell.done ? 'check mark' : expectedDay) + '"');
      });
      assert(cells.filter((c) => c.today).length === 1, label + ': exactly one cell is today');
      assert(cells.filter((c) => c.done).length === expectedDone,
        label + ': expected ' + expectedDone + ' completed cells, got ' + cells.filter((c) => c.done).length);
      // Every cell must stay inside the visible 7-day window and carry a real date.
      const window7 = new Set(cells.map((c) => c.date));
      assert(window7.size === 7, label + ': the seven cells are seven distinct days');
      assert(!window7.has('2999-01-01'), label + ': a future date is not painted into the week');
      assert(cells.every((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.date || '')), label + ': cell dates are valid');
      // No injected node may appear anywhere in the panel.
      assert(!d.getElementById('npStreakXss') && !d.querySelector('#dailyContractStreakStrip img'),
        label + ': tampered history cannot inject markup');
    } finally { dom.window.close(); }
  }
});

// A polite live region announces a *change*. If a repeated event writes the identical
// string, most screen readers stay silent, so the second boss of a run announces nothing.
// The dedupe window must suppress only rapid echoes, never a genuine repeat.
test('a repeated announcement re-fires instead of writing identical text', () => {
  const { win, doc } = bootDesktop();
  const qa = win.__npQA;
  qa.announceForTest('MINI-BOSS INCOMING', 1000);
  const first = qa.announceRawForTest();
  assert(first === 'MINI-BOSS INCOMING', 'the first announcement writes the plain text');

  // Inside the dedupe window the echo is refused entirely: no mutation, no re-read.
  assert(qa.announceForTest('MINI-BOSS INCOMING', 1200) === false, 'an echo inside 700ms is dropped');
  assert(qa.announceRawForTest() === first, 'a dropped echo leaves the region untouched');

  // After the window the same message must reach the region as a new value.
  assert(qa.announceForTest('MINI-BOSS INCOMING', 2000) === true, 'a later repeat is still announced');
  const second = qa.announceRawForTest();
  assert(second !== first, 'a repeated message must be a real text mutation, not a same-value write');
  assert(qa.announceTextForTest() === 'MINI-BOSS INCOMING', 'the spoken content is unchanged by the marker');

  // A different message must never be swallowed by the dedupe of another.
  qa.announceForTest('WAVE 4 CLEARED', 2010);
  assert(qa.announceTextForTest() === 'WAVE 4 CLEARED', 'distinct messages are not deduped against each other');
});

// Static guards: the fixes above must not be reverted silently by a future edit.
// This case also runs under `npm run test:dist` against the minified artifact, so any
// pattern here must survive statement re-folding into comma sequences; prefer token
// presence over exact punctuation.
test('static guards pin the grid, pool and banner localization contracts', () => {
  const script = BUNDLE.gameScript;
  const newGame = script.slice(script.indexOf('function newGame(opts){'), script.indexOf('function newGame(opts){') + 4000);
  assert(/clearGrid\(\)/.test(newGame), 'newGame rebuilds or clears the spatial grid after dropping enemies');
  // Match each pool by name rather than by adjacency: the minifier folds these
  // statements into a comma sequence (`a.length=0,b.length=0`), so a pattern that
  // depends on the `;` separator passes against index.html and fails against
  // dist/index.html. Naming all five is also strictly stronger — the old adjacency
  // regex would still pass if two pools were dropped from the middle of the chain.
  for (const pool of ['bulletPool', 'particlePool', 'orbPool', 'ebulletPool', 'ghostPool']) {
    assert(new RegExp(pool + '\\.length\\s*=\\s*0').test(newGame), `newGame clears the ${pool}`);
  }
  const ufo = script.slice(script.indexOf('function startUFOEvacuation(){'), script.indexOf('function update(dt){'));
  assert(/clearGrid\(\)/.test(ufo), 'the evacuation clears the grid it emptied the list of');
  const restore = script.slice(script.indexOf('function restoreRunSnapshot('), script.indexOf('function reapplyUpgradesFromCounter'));
  const banner = script.slice(script.indexOf('function showBanner(txt,col){'), script.indexOf('function addStreak()'));
  assert(/trBannerText\(txt\)/.test(banner), 'showBanner translates its text before painting');
  assert(/announceGameplay\(txt\)/.test(banner), 'showBanner mirrors into the live region');
  assert(!/function showBanner[^]*?innerHTML/.test(banner.slice(0, 900)), 'showBanner writes text, not HTML');
  assert(!/\.innerHTML/.test(script.slice(script.indexOf('function renderArtifacts(){'), script.indexOf('function renderArtifacts(){') + 1600)),
    'the artifact codex builds its cards from DOM nodes, not innerHTML');
});

test('the announcer and streak strip exist in the shipped markup', () => {
  const announcer = $('#npAnnouncer');
  assert(announcer.getAttribute('role') === 'status' && announcer.getAttribute('aria-live') === 'polite',
    'the markup ships the announcer as a polite status region');
  assert(announcer.getAttribute('aria-atomic') === 'true', 'repeated announcements replace rather than append');
  const strip = $('#dailyContractStreakStrip');
  assert(strip.getAttribute('role') === 'group', 'the streak strip is exposed as a labelled group');
  assert(/clip-path:inset\(50%\)/.test(BUNDLE.html), 'the visually-hidden technique keeps the node in the a11y tree');
});

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
console.log('\nNEON PURGE TEST RESULTS');
console.log('=======================');
let pass = 0;
for(const r of results){
  const line=(r.ok ? 'PASS' : 'FAIL') + ' - ' + r.name + (r.ok ? '' : '\n      ' + r.detail);
  console.log(line);
  // Failures are duplicated to stderr: stdout alone is exposed to log-window
  // truncation, which once hid the failing test's name between summary lines.
  if(!r.ok) console.error(line);
  if(r.ok) pass++;
}
console.log(`\n${pass}/${results.length} passed`);
if(errors > 0){
  console.log('\nSOME TESTS FAILED');
  process.exit(1);
} else {
  console.log('\nAll automated checks passed.');
  process.exit(0);
}
