// NEON PURGE — controlled game-loop CPU benchmark in real Chromium.
//
// The game callback and canvas render path execute in Chromium. Game-loop rAF
// delivery is manually stepped at fixed 60 Hz timestamps so host scheduling and
// display refresh do not contaminate callback CPU measurements. This is NOT a
// browser FPS, compositor, GPU, input-latency, or physical-display benchmark.
// See `node scripts/browser-bench.js --help` for usage and limitations.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { normalizeDifference, signTestP, TIE_TOLERANCE } = require('./lib/paired-stats');
const { prepareInvulnerablePlayer } = require('./lib/benchmark-workload');

const ROOT = path.resolve(__dirname, '..');
const DEFAULTS = {
  repeat: 15,
  seed: 20261210,
  menuFrames: 180,
  combatFrames: 300,
  sceneWarmupMs: 1000,
  enemyCount: 4,
  gfx: 2,
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  mode: 'fixed',
  headless: true,
  comboQuestProbe: false,
  adventureMap: null,
};
// The base sub-nanosecond cushion keeps synthetic intervals above the game's
// exact 60 Hz render gate at ordinary performance.now() origins. The helper
// below enlarges it when a large absolute timestamp would quantize that margin.
const STEP_MS = 1000 / 60 + 1e-7;
const LIVE_CAPTURE_TIMEOUT_MS = 120_000;

function fixedStepMsAtOrigin(origin, requestedStepMs = STEP_MS) {
  if (!Number.isFinite(origin)) throw new Error('fixed virtual timestamp origin must be finite');
  if (!Number.isFinite(requestedStepMs) || requestedStepMs <= 0) throw new Error('fixed virtual step must be a positive finite number');
  // EPSILON * |origin| bounds one timestamp ULP; staying a full bound above
  // the render gate leaves room for rounding in origin + step at exponent edges.
  const precisionGuardMs = Number.EPSILON * Math.max(1, Math.abs(origin));
  const safeStepMs = Math.max(requestedStepMs, 1000 / 60 + precisionGuardMs);
  // The game loop clamps dt at 50 ms, but such a coarse step would no longer
  // be a meaningful fixed-60-Hz benchmark. Reject unsupported synthetic origins.
  if (safeStepMs > 17) throw new Error('fixed virtual timestamp origin exceeds the supported 60 Hz precision range');
  return safeStepMs;
}
const COMBO_PROBE_TIMER_SLACK_MS = 60_000;
const OVER_33_3_THRESHOLD_MS = 1000 / 30;

function comboProbeTimerMs(combatFrames) {
  if (!Number.isSafeInteger(combatFrames) || combatFrames < 1) throw new Error('combo probe requires a positive safe-integer frame count');
  return Math.max(
    LIVE_CAPTURE_TIMEOUT_MS + COMBO_PROBE_TIMER_SLACK_MS,
    combatFrames * STEP_MS + COMBO_PROBE_TIMER_SLACK_MS,
  );
}

function expectedWeatherForMap(map) {
  return map === 'sahara' ? 'sandstorm' : 'rain';
}

function positiveInt(value, flag) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`${flag} must be a positive safe integer`);
  return n;
}

function parseArgs(argv) {
  const args = { ...DEFAULTS, targets: [], json: null, commit: null, baselineCommit: null, candidateCommit: null };
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`missing value for ${flag}`);
      return argv[++i];
    };
    if (flag === '--ab') args.targets = [next(), next()];
    else if (flag === '--target') args.targets = [next()];
    else if (flag === '--repeat') args.repeat = positiveInt(next(), flag);
    else if (flag === '--seed') args.seed = positiveInt(next(), flag);
    else if (flag === '--menu-frames') args.menuFrames = positiveInt(next(), flag);
    else if (flag === '--combat-frames') args.combatFrames = positiveInt(next(), flag);
    else if (flag === '--scene-warmup-ms') args.sceneWarmupMs = positiveInt(next(), flag);
    else if (flag === '--enemy-count') args.enemyCount = positiveInt(next(), flag);
    else if (flag === '--gfx') args.gfx = Number(next());
    else if (flag === '--mode') args.mode = next();
    else if (flag === '--headed') args.headless = false;
    else if (flag === '--headless') args.headless = true;
    else if (flag === '--combo-quest-probe') args.comboQuestProbe = true;
    else if (flag === '--adventure-map') args.adventureMap = next();
    else if (flag === '--json') args.json = next();
    else if (flag === '--commit') args.commit = next();
    else if (flag === '--baseline-commit') args.baselineCommit = next();
    else if (flag === '--candidate-commit') args.candidateCommit = next();
    else if (flag === '--help' || flag === '-h') args.help = true;
    else throw new Error(`unknown option: ${flag}`);
  }
  if (!args.targets.length) args.targets = [path.join(ROOT, 'index.html')];
  if (args.targets.length < 1 || args.targets.length > 2) throw new Error('supply one target or exactly two paths after --ab');
  if (!Number.isInteger(args.gfx) || args.gfx < 0 || args.gfx > 3) throw new Error('--gfx must be an integer from 0 to 3');
  if (!['fixed', 'live'].includes(args.mode)) throw new Error('--mode must be fixed or live');
  if (args.adventureMap !== null && !['mutated', 'sahara'].includes(args.adventureMap)) {
    throw new Error('--adventure-map must be mutated or sahara');
  }
  if (args.mode === 'live' && (args.menuFrames < 2 || args.combatFrames < 2)) {
    throw new Error('live mode requires at least two menu and combat callbacks to measure frame intervals');
  }
  if (args.targets.length === 1 && (args.baselineCommit || args.candidateCommit)) throw new Error('per-arm commit flags require --ab');
  return args;
}

function quantile(values, q) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
}

function median(values) {
  const finite = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!finite.length) return null;
  const middle = Math.floor(finite.length / 2);
  return finite.length % 2 ? finite[middle] : (finite[middle - 1] + finite[middle]) / 2;
}

function formatNumber(value, digits = 4) {
  const tolerance = 0.5 * (10 ** -digits);
  return (Math.abs(value) < tolerance ? 0 : value).toFixed(digits);
}

function summarize(values, kind = 'cpu') {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) throw new Error(`no finite ${kind} samples were recorded`);
  const result = {
    n: finite.length,
    meanMs: finite.reduce((sum, value) => sum + value, 0) / finite.length,
    medianMs: median(finite),
    p95Ms: quantile(finite, 0.95),
    p99Ms: quantile(finite, 0.99),
    maxMs: Math.max(...finite),
  };
  if (kind === 'interval') {
    // A 60 Hz rAF timestamp is commonly reported as 16.7–16.8 ms; 17 ms
    // avoids classifying that normal timestamp quantization as a missed frame.
    result.over17Pct = finite.filter((value) => value > 17).length / finite.length * 100;
    // Strictly greater than 1000/30 ms (33⅓ ms), not decimal 33.3 ms.
    result.over33_3Pct = finite.filter((value) => value > OVER_33_3_THRESHOLD_MS).length / finite.length * 100;
  } else {
    result.over8_33Pct = finite.filter((value) => value > 1000 / 120).length / finite.length * 100;
    result.over16_67Pct = finite.filter((value) => value > 1000 / 60).length / finite.length * 100;
  }
  return result;
}

function describeEnvironment() {
  const cpus = os.cpus();
  let sourceCommit = null;
  try { sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (_) {}
  return {
    node: process.version,
    cpu: cpus.length ? cpus[0].model.trim() : 'unknown',
    logicalCores: cpus.length,
    ramBytes: os.totalmem(),
    platform: `${os.type()} ${os.release()} ${os.arch()}`,
    checkoutCommit: sourceCommit,
  };
}

function safeJsonArray(value, fallback) {
  if (!value) return fallback;
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
    throw new Error('NP_CHROMIUM_ARGS must be a JSON array of strings');
  }
  return parsed;
}

function initScript(seed, gfx, mode) {
  return `(() => {
    let randomState = (${seed} >>> 0) || 1;
    Math.random = function seededRandom() {
      randomState ^= randomState << 13; randomState >>>= 0;
      randomState ^= randomState >>> 17;
      randomState ^= randomState << 5; randomState >>>= 0;
      return randomState / 4294967296;
    };
    try {
      localStorage.setItem('np_settings_v3', JSON.stringify({
        gfx: ${gfx}, shake: true, reduceMotion: false, colorIntensity: 1,
        textScale: 1, autoFire: false, musicWanted: false, mobileMode: false,
        mobileLowPerf: false, fpsCap: 60, lang: 'en'
      }));
    } catch (_) {}

    const nativeRAF = window.requestAnimationFrame.bind(window);
    const nativeCancelRAF = window.cancelAnimationFrame.bind(window);
    if (${JSON.stringify(mode)} === 'live') {
      let collecting = false, previousTs = null, targetFrames = 0, resolveMeasure = null, rejectMeasure = null, timeoutId = null;
      let loopCpuMs = [], rAFIntervalMs = [], lowQualityActivatedDuringCapture = false;
      const snapshot = () => ({ loopCpuMs: loopCpuMs.slice(), rAFIntervalMs: rAFIntervalMs.slice(), lowQualityActivatedDuringCapture, overflow: false });
      function finish(error) {
        if (!resolveMeasure) return;
        collecting = false;
        if (timeoutId !== null) clearTimeout(timeoutId);
        timeoutId = null;
        const resolve = resolveMeasure, reject = rejectMeasure;
        resolveMeasure = rejectMeasure = null;
        if (error) reject(error); else resolve(snapshot());
      }
      window.requestAnimationFrame = function measuredGameRAF(callback) {
        const isGameLoop = callback.name === 'loop';
        return nativeRAF((ts) => {
          if (!isGameLoop) { callback(ts); return; }
          const started = performance.now();
          let callbackError = null;
          try { callback(ts); } catch (error) { callbackError = error; }
          if (collecting) {
            const callbackEnded = performance.now();
            const callbackDurationMs = callbackEnded - started;
            if (window.__npQA && window.__npQA.getQuality().lowQuality) lowQualityActivatedDuringCapture = true;
            loopCpuMs.push(callbackDurationMs);
            rAFIntervalMs.push(previousTs === null ? NaN : ts - previousTs);
            previousTs = ts;
            if (callbackError) finish(new Error('game-loop callback threw during live frame capture: ' + callbackError));
            else if (loopCpuMs.length >= targetFrames) finish(null);
          }
          if (callbackError) throw callbackError;
        });
      };
      window.__npBrowserPerf = {
        measure(frames, timeoutMs = ${LIVE_CAPTURE_TIMEOUT_MS}) {
          if (!Number.isSafeInteger(frames) || frames < 1) return Promise.reject(new Error('invalid live frame count'));
          if (resolveMeasure) return Promise.reject(new Error('a live frame measurement is already active'));
          loopCpuMs = []; rAFIntervalMs = []; previousTs = null; targetFrames = frames;
          lowQualityActivatedDuringCapture = !!(window.__npQA && window.__npQA.getQuality().lowQuality);
          collecting = true;
          return new Promise((resolve, reject) => {
            resolveMeasure = resolve; rejectMeasure = reject;
            timeoutId = setTimeout(() => finish(new Error('timed out waiting for ' + frames + ' game-loop frames')), timeoutMs);
          });
        },
      };
      return;
    }
    const getSafeFixedStep = ${fixedStepMsAtOrigin.toString()};
    const pending = [];
    const samples = new Float64Array(12000);
    let nextId = 0, virtualNow = performance.now(), sampleCount = 0, collecting = false, overflow = false;
    let renderCount = 0, renderCounterInstalled = false;
    window.requestAnimationFrame = function controlledGameRAF(callback) {
      if (callback.name !== 'loop') return nativeRAF(callback);
      const id = -(++nextId);
      pending.push({ id, callback });
      return id;
    };
    window.cancelAnimationFrame = function cancelControlledGameRAF(id) {
      if (id >= 0) return nativeCancelRAF(id);
      const index = pending.findIndex((frame) => frame.id === id);
      if (index >= 0) pending.splice(index, 1);
    };
    function stepOne(stepMs) {
      const frame = pending.shift();
      if (!frame) throw new Error('game loop did not queue its next animation frame');
      virtualNow += getSafeFixedStep(virtualNow, stepMs);
      const start = performance.now();
      frame.callback(virtualNow);
      const elapsed = performance.now() - start;
      if (collecting) {
        if (sampleCount >= samples.length) overflow = true;
        else samples[sampleCount++] = elapsed;
      }
    }
    function installRenderCounter() {
      if (renderCounterInstalled) return;
      const canvas = document.getElementById('game');
      const context = canvas && canvas.getContext('2d');
      if (!context || typeof context.clearRect !== 'function') throw new Error('main game canvas context is unavailable for render counting');
      const clearRect = context.clearRect;
      context.clearRect = function countedGameCanvasClear(...args) {
        if (collecting) renderCount++;
        return clearRect.apply(this, args);
      };
      renderCounterInstalled = true;
    }
    window.__npBrowserPerf = {
      rebase() { virtualNow = performance.now(); },
      pendingCount() { return pending.length; },
      advance(frames) {
        if (!Number.isSafeInteger(frames) || frames < 0) throw new Error('invalid frame count');
        for (let i = 0; i < frames; i++) stepOne(${STEP_MS});
        return frames;
      },
      advanceUntilEnemies(target, maxFrames) {
        for (let i = 0; i < maxFrames; i++) {
          if (window.__npQA.getCounts().enemies >= target) return i;
          stepOne(${STEP_MS});
        }
        throw new Error('normal-enemy workload did not reach ' + target + ' entities');
      },
      start() {
        installRenderCounter();
        sampleCount = 0;
        renderCount = 0;
        overflow = false;
        collecting = true;
      },
      stop() { collecting = false; },
      snapshot() { return { loopCpuMs: Array.from(samples.subarray(0, sampleCount)), renderCount, overflow }; }
    };
  })();`;
}

function contentType(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  })[ext] || 'application/octet-stream';
}

function installComboQuestProbeHooks(html) {
  const source = String(html);
  const apiStart = source.indexOf('window.__npQA={');
  if (apiStart < 0) throw new Error('combo-quest probe requires a window.__npQA test API');
  const apiEnd = source.indexOf('\n    };', apiStart);
  if (apiEnd < 0) throw new Error('could not locate the end of the window.__npQA test API');
  const api = source.slice(apiStart, apiEnd);
  const playerMarker = 'getPlayer(){return player;}';
  const playerAt = api.indexOf(playerMarker);
  if (playerAt < 0) throw new Error('combo-quest probe requires the __npQA getPlayer hook');
  const hooks = [
    ['tickCombo(dt){', "      tickCombo(dt){if(typeof tickCombo==='function')tickCombo(dt);},"],
    ['getComboState(){', '      getComboState(){return {count:comboState.count,timer:comboState.timer};},'],
    ['setComboState(count,timer){', '      setComboState(count,timer){if(!Number.isFinite(count)||!Number.isFinite(timer))return false;comboState.count=Math.max(0,Math.floor(count));comboState.timer=Math.max(0,timer);return true;},'],
    ['setComboQuestProbe(total){', "      setComboQuestProbe(total){if(!questSystem||!Array.isArray(questSystem.side)||!Number.isSafeInteger(total)||total<2)return false;const q={id:'combo_reach',type:'combo',target:'reach',title:'COMBO CHAIN',total,progress:0,completed:false,main:false,reward:{xp:0,mats:{}}};if(questSystem.side.length)questSystem.side[0]=q;else questSystem.side.push(q);updateQuestUI();return true;},"],
  ];
  const missing = hooks.filter(([marker]) => !api.includes(marker)).map(([, hook]) => hook);
  if (!missing.length) return source;
  const insertAt = apiStart + playerAt;
  return source.slice(0, insertAt) + missing.join('\n') + '\n      ' + source.slice(insertAt);
}

async function startServer(targets, suppliedBundles = null) {
  const bundles = suppliedBundles || targets.map((target) => fs.readFileSync(target));
  const assetsRoot = path.resolve(ROOT, 'Assets');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const requested = Number(url.searchParams.get('arm'));
      const arm = Number.isInteger(requested) && requested >= 0 && requested < bundles.length ? requested : 0;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(bundles[arm]);
      return;
    }
    if (url.pathname.startsWith('/Assets/')) {
      let relative;
      try { relative = decodeURIComponent(url.pathname.slice('/Assets/'.length)); } catch (_) { res.writeHead(400).end(); return; }
      const file = path.resolve(assetsRoot, relative);
      if (!file.startsWith(assetsRoot + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return { server, baseURL: `http://127.0.0.1:${address.port}` };
}

async function measureOne(bundleIndex, label, args, baseURL) {
  const expectedWeather = expectedWeatherForMap(args.adventureMap);
  const launchArgs = safeJsonArray(process.env.NP_CHROMIUM_ARGS, ['--no-sandbox', '--disable-dev-shm-usage']);
  const launchOptions = { headless: args.headless, args: launchArgs, timeout: 30000 };
  if (process.env.NP_CHROMIUM_EXECUTABLE) launchOptions.executablePath = process.env.NP_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(launchOptions);
  const startedAt = Date.now();
  try {
    const context = await browser.newContext({
      viewport: args.viewport,
      deviceScaleFactor: args.deviceScaleFactor,
      reducedMotion: 'no-preference',
      colorScheme: 'dark',
    });
    await context.addInitScript(initScript(args.seed, args.gfx, args.mode));
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    const localRequestFailures = [];
    page.on('pageerror', (error) => pageErrors.push(String(error && error.message || error)));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push({ text: message.text().slice(0, 500), location: message.location() });
    });
    page.on('requestfailed', (request) => {
      if (request.url().startsWith(baseURL)) localRequestFailures.push({ url: request.url(), failure: request.failure() && request.failure().errorText });
    });
    await page.route('**/*', (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin === baseURL) return route.continue();
      return route.abort();
    });

    const navigationStart = Date.now();
    await page.goto(`${baseURL}/index.html?arm=${bundleIndex}`, { waitUntil: 'load', timeout: 60000 });
    const bootMs = Date.now() - navigationStart;
    await page.waitForFunction(() => !!(window.__npQA && window.__npBrowserPerf), null, { timeout: 30000 });
    const initialState = await page.evaluate(() => ({
      title: document.title,
      state: window.__npQA.getState(),
      quality: window.__npQA.getQuality(),
      visibility: document.visibilityState,
      hasFocus: document.hasFocus(),
      hardwareConcurrency: navigator.hardwareConcurrency,
      devicePixelRatio: window.devicePixelRatio,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      screen: { width: window.screen.width, height: window.screen.height, colorDepth: window.screen.colorDepth },
      mode: window.__npQA.getMode(),
    }));
    if (initialState.title !== 'NEON PURGE' || initialState.state !== 'menu') throw new Error(`unexpected boot state: ${initialState.title}/${initialState.state}`);
    if (initialState.visibility !== 'visible') throw new Error(`page is not visible: ${initialState.visibility}`);
    if (!args.headless && args.mode === 'live' && !initialState.hasFocus) throw new Error('headed live benchmark page is not the focused foreground tab');
    if (initialState.quality.GFX !== args.gfx || initialState.quality.fpsCap !== 60 || initialState.quality.lowQuality || initialState.quality.mobileLowPerf || initialState.quality.mobileMode) {
      throw new Error(`requested graphics/device settings were not active: ${JSON.stringify(initialState.quality)}`);
    }

    let menu;
    if (args.mode === 'live') {
      menu = await page.evaluate(async (frames) => {
        const probe = window.__npBrowserPerf;
        await probe.measure(60); // discard initial render/renderer warm-up
        return probe.measure(frames);
      }, args.menuFrames);
    } else {
      await page.waitForTimeout(250);
      menu = await page.evaluate((frames) => {
        const probe = window.__npBrowserPerf;
        if (probe.pendingCount() !== 1) throw new Error(`expected one queued game loop before menu sample; got ${probe.pendingCount()}`);
        probe.rebase();
        probe.advance(60); // discard initial render/renderer warm-up
        probe.start();
        probe.advance(frames);
        probe.stop();
        return probe.snapshot();
      }, args.menuFrames);
    }
    if (await page.evaluate(() => window.__npQA.getState()) !== 'menu') throw new Error('menu workload changed the game state');

    if (args.adventureMap) {
      await page.evaluate((map) => {
        window.selectGameMode('adventure');
        window.selectAdventureMap(map);
        window.startFreshRun();
      }, args.adventureMap);
    } else {
      await page.locator('#startBtn').click();
      await page.locator('.dbtn[data-d="2"]').click();
      await page.locator('#diffOkBtn').click();
    }
    if (args.mode === 'live') {
      await page.waitForFunction(() => window.__npQA.isInputReady(), null, { timeout: 30000 });
    }
    const entrySetup = await page.evaluate((mode) => {
      const probe = window.__npBrowserPerf;
      if (mode === 'fixed') probe.advance(120); // complete the fixed-duration gameplay-entry transition
      return {
        state: window.__npQA.getState(),
        inputReady: window.__npQA.isInputReady(),
        selectedDifficulty: document.querySelector('.dbtn.sel') && document.querySelector('.dbtn.sel').dataset.d,
        mode: window.__npQA.getMode(),
      };
    }, args.mode);
    const expectedEntryMode = args.adventureMap ? 'adventure' : 'classic';
    const invalidClassicEntry = !args.adventureMap && entrySetup.selectedDifficulty !== '2';
    if (entrySetup.state !== 'playing' || !entrySetup.inputReady || invalidClassicEntry || entrySetup.mode !== expectedEntryMode) {
      throw new Error(`benchmark run did not reach a stable playable state: ${JSON.stringify(entrySetup)}`);
    }

    await page.evaluate(`(() => {
      const qa = window.__npQA;
      (${prepareInvulnerablePlayer.toString()})(qa);
      qa.setWeather(${JSON.stringify(expectedWeather)});
    })()`);
    let enemyRampFrames = null, enemyRampMs = 0, enemySpawnMethod = args.mode === 'live' ? 'natural in-game spawn' : 'natural fixed-step';
    if (args.mode === 'live') {
      const rampStart = Date.now();
      await page.waitForFunction((target) => window.__npQA.getCounts().enemies >= target, args.enemyCount, { timeout: 60000, polling: 50 });
      enemyRampMs = Date.now() - rampStart;
    } else {
      enemyRampFrames = await page.evaluate((target) => window.__npBrowserPerf.advanceUntilEnemies(target, target * 240), args.enemyCount);
    }
    const sceneSetup = await page.evaluate(({ enemyCount, seed, enemyRampFrames, enemyRampMs, enemySpawnMethod, comboQuestProbeEnabled }) => {
      const qa = window.__npQA;
      const normalEnemiesBeforeBoss = qa.getCounts().enemies;
      qa.spawnBossNow(0);
      const player = qa.getPlayer();
      player.maxHp = Math.max(player.maxHp, 100000000);
      player.hp = Math.max(player.hp, player.maxHp);
      let comboQuestProbe = null;
      if (comboQuestProbeEnabled) {
        if (typeof qa.setComboQuestProbe !== 'function' || typeof qa.setComboState !== 'function' || typeof qa.getComboState !== 'function') {
          throw new Error('the target does not expose combo-quest probe controls');
        }
        comboQuestProbe = { controlsAvailable: true, prepareAndArmAt: 'measurement boundary', questTotal: 3, expectedProgressAfterArm: 0 };
      }
      return {
        state: qa.getState(),
        weather: qa.getWeather(),
        counts: qa.getCounts(),
        quality: qa.getQuality(),
        bossActive: qa.getBossActive(),
        normalEnemiesBeforeBoss,
        requestedEnemyCount: enemyCount,
        enemyRampFrames,
        enemyRampMs,
        enemySpawnMethod,
        comboQuestProbe,
        seed,
      };
    }, { enemyCount: args.enemyCount, seed: args.seed, enemyRampFrames, enemyRampMs, enemySpawnMethod, comboQuestProbeEnabled: args.comboQuestProbe });
    if (sceneSetup.state !== 'playing' || !sceneSetup.bossActive) throw new Error(`combat scene did not remain playable with a boss: ${JSON.stringify(sceneSetup)}`);
    if (sceneSetup.weather !== expectedWeather) throw new Error(`unexpected combat weather at scene setup: expected ${expectedWeather}, got ${sceneSetup.weather}`);
    if (sceneSetup.normalEnemiesBeforeBoss < args.enemyCount) throw new Error('normal-enemy workload did not reach the requested count');
    if (sceneSetup.quality.GFX !== args.gfx || sceneSetup.quality.mobileLowPerf || (args.mode === 'fixed' && sceneSetup.quality.lowQuality)) throw new Error(`quality settings changed during workload: ${JSON.stringify(sceneSetup.quality)}`);

    if (args.mode === 'live') {
      // Ignore the temporary adaptive-quality response while the encounter ramps;
      // the timed window uses the recovered high-quality render path.
      await page.waitForFunction(() => !window.__npQA.getQuality().lowQuality, null, { timeout: 30000, polling: 100 });
      await page.waitForTimeout(args.sceneWarmupMs);
    }
    else await page.evaluate((frames) => window.__npBrowserPerf.advance(frames), Math.ceil(args.sceneWarmupMs / STEP_MS));
    // Arm only after warmup; the timer covers the live timeout or requested fixed-step duration.
    const probeTimerMs = comboProbeTimerMs(args.combatFrames);
    const sceneBefore = await page.evaluate(({ comboQuestProbeEnabled, timerMs }) => {
      const qa = window.__npQA;
      let comboQuestProbe = null;
      if (comboQuestProbeEnabled) {
        if (!qa.setComboQuestProbe(3) || !qa.setComboState(1, timerMs)) throw new Error('could not arm the combo-quest probe at the measurement boundary');
        const combo = qa.getComboState();
        const widget = document.getElementById('questWidget');
        const probeCard = widget && Array.from(widget.querySelectorAll('.questCard')).find((card) => {
          const title = card.querySelector('.qTitle');
          return title && title.textContent === 'COMBO CHAIN' && card.textContent.includes('SIDE · 0/3');
        });
        comboQuestProbe = {
          active: combo.count === 1 && combo.timer > 0,
          comboCount: combo.count,
          comboTimerMs: combo.timer,
          titlePresent: !!probeCard,
          zeroProgress: !!probeCard,
        };
        if (!comboQuestProbe.active || !comboQuestProbe.titlePresent || !comboQuestProbe.zeroProgress) {
          throw new Error(`combo-quest probe did not arm cleanly: ${JSON.stringify(comboQuestProbe)}`);
        }
      }
      return { state: qa.getState(), weather: qa.getWeather(), counts: qa.getCounts(), quality: qa.getQuality(), comboQuestProbe };
    }, { comboQuestProbeEnabled: args.comboQuestProbe, timerMs: probeTimerMs });
    const combat = args.mode === 'live'
      ? await page.evaluate((frames) => window.__npBrowserPerf.measure(frames), args.combatFrames)
      : await page.evaluate((frames) => {
        const probe = window.__npBrowserPerf;
        probe.start();
        probe.advance(frames);
        probe.stop();
        return probe.snapshot();
      }, args.combatFrames);
    const sceneAfter = await page.evaluate((comboQuestProbeEnabled) => {
      const qa = window.__npQA;
      const widget = document.getElementById('questWidget');
      const combo = comboQuestProbeEnabled ? qa.getComboState() : null;
      const probeCard = comboQuestProbeEnabled && widget && Array.from(widget.querySelectorAll('.questCard')).find((card) => {
        const title = card.querySelector('.qTitle');
        return title && title.textContent === 'COMBO CHAIN' && card.textContent.includes('SIDE · 0/3');
      });
      return {
        state: qa.getState(),
        weather: qa.getWeather(),
        counts: qa.getCounts(),
        quality: qa.getQuality(),
        comboQuestProbe: comboQuestProbeEnabled ? {
          active: combo.count === 1 && combo.timer > 0,
          comboCount: combo.count,
          comboTimerMs: combo.timer,
          titlePresent: !!probeCard,
          zeroProgress: !!probeCard,
        } : null,
      };
    }, args.comboQuestProbe);
    const displayState = await page.evaluate(() => {
      let webgl = { supported: false };
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (gl) {
          const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
          webgl = {
            supported: true,
            version: gl.getParameter(gl.VERSION),
            vendor: debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : null,
            renderer: debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : null,
          };
        }
      } catch (error) { webgl = { supported: false, error: String(error && error.message || error) }; }
      return {
        visibility: document.visibilityState,
        hasFocus: document.hasFocus(),
        devicePixelRatio: window.devicePixelRatio,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        screen: { width: window.screen.width, height: window.screen.height, colorDepth: window.screen.colorDepth },
        webgl,
      };
    });

    if (menu.overflow || combat.overflow) throw new Error('callback sample buffer overflowed');
    if (menu.loopCpuMs.length !== args.menuFrames || combat.loopCpuMs.length !== args.combatFrames) throw new Error('incomplete callback CPU sample');
    if (args.mode === 'live' && (menu.rAFIntervalMs.filter(Number.isFinite).length < args.menuFrames - 1 || combat.rAFIntervalMs.filter(Number.isFinite).length < args.combatFrames - 1)) throw new Error('incomplete native rAF interval sample');
    if (args.mode === 'fixed' && (menu.renderCount !== args.menuFrames || combat.renderCount !== args.combatFrames)) {
      throw new Error(`fixed-mode render workload mismatch: expected ${args.menuFrames} menu and ${args.combatFrames} combat renders, got ${menu.renderCount} and ${combat.renderCount}`);
    }
    if (pageErrors.length) throw new Error(`uncaught browser page errors: ${pageErrors.join('; ')}`);
    if (sceneBefore.weather !== expectedWeather || sceneAfter.weather !== expectedWeather) {
      throw new Error(`combat weather changed or did not match the requested workload: expected ${expectedWeather}, got ${sceneBefore.weather} before and ${sceneAfter.weather} after capture`);
    }
    if (sceneAfter.state !== 'playing' || sceneAfter.quality.mobileLowPerf || (args.mode === 'fixed' && sceneAfter.quality.lowQuality)) throw new Error(`combat workload became invalid: ${JSON.stringify(sceneAfter)}`);
    if (args.mode === 'live' && combat.lowQualityActivatedDuringCapture) throw new Error('adaptive low-quality mode activated during the timed combat window');
    if (args.mode === 'live' && (sceneBefore.quality.lowQuality || sceneAfter.quality.lowQuality)) throw new Error('adaptive low-quality mode was active at a timed combat endpoint');
    if (args.comboQuestProbe && (
      !sceneBefore.comboQuestProbe?.active || sceneBefore.comboQuestProbe.comboCount !== 1 || sceneBefore.comboQuestProbe.comboTimerMs <= 0 ||
      !sceneAfter.comboQuestProbe?.active || sceneAfter.comboQuestProbe.comboCount !== 1 || sceneAfter.comboQuestProbe.comboTimerMs <= 0 ||
      !sceneAfter.comboQuestProbe.titlePresent || !sceneAfter.comboQuestProbe.zeroProgress
    )) {
      throw new Error(`active combo-quest probe changed or expired during the timed window: ${JSON.stringify({ before: sceneBefore.comboQuestProbe, after: sceneAfter.comboQuestProbe })}`);
    }
    if (!args.headless && args.mode === 'live' && (displayState.visibility !== 'visible' || !displayState.hasFocus)) {
      throw new Error(`headed live benchmark lost foreground visibility during sampling: ${JSON.stringify(displayState)}`);
    }

    return {
      label,
      bootMs,
      browserVersion: browser.version(),
      userAgent: await page.evaluate(() => navigator.userAgent),
      runElapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
      initialState,
      displayState,
      entrySetup,
      sceneSetup,
      sceneBefore,
      sceneAfter,
      menu: {
        callbackCpu: summarize(menu.loopCpuMs),
        frameInterval: menu.rAFIntervalMs ? summarize(menu.rAFIntervalMs, 'interval') : null,
        renderCount: Number.isSafeInteger(menu.renderCount) ? menu.renderCount : null,
        samplesMs: menu.loopCpuMs,
        frameIntervalsMs: menu.rAFIntervalMs || null,
      },
      combat: {
        callbackCpu: summarize(combat.loopCpuMs),
        frameInterval: combat.rAFIntervalMs ? summarize(combat.rAFIntervalMs, 'interval') : null,
        renderCount: Number.isSafeInteger(combat.renderCount) ? combat.renderCount : null,
        lowQualityActivatedDuringCapture: combat.lowQualityActivatedDuringCapture ?? null,
        samplesMs: combat.loopCpuMs,
        frameIntervalsMs: combat.rAFIntervalMs || null,
      },
      browserErrors: { pageErrors, consoleErrors, localRequestFailures },
    };
  } finally {
    await browser.close();
  }
}

function aggregateStats(stats) {
  const aggregate = {};
  const keys = Object.keys(stats[0]).filter((key) => key !== 'n');
  for (const key of keys) aggregate[`medianRun${key[0].toUpperCase()}${key.slice(1)}`] = median(stats.map((sample) => sample[key]));
  aggregate.perRun = stats;
  return aggregate;
}

function aggregateRuns(runs, phase) {
  const frameInterval = runs[0][phase].frameInterval
    ? aggregateStats(runs.map((run) => run[phase].frameInterval))
    : null;
  return {
    callbackCpu: aggregateStats(runs.map((run) => run[phase].callbackCpu)),
    frameInterval,
  };
}

function readPath(object, dottedPath) {
  return dottedPath.split('.').reduce((value, part) => value == null ? null : value[part], object);
}

function xorshift(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

function bootstrapMedianCI(values, seed) {
  if (values.length < 2) return null;
  const random = xorshift(seed);
  const bootstrapped = new Float64Array(10000);
  const sample = new Array(values.length);
  for (let b = 0; b < bootstrapped.length; b++) {
    for (let i = 0; i < values.length; i++) sample[i] = values[Math.floor(random() * values.length)];
    bootstrapped[b] = median(sample);
  }
  return { low: quantile(Array.from(bootstrapped), 0.025), high: quantile(Array.from(bootstrapped), 0.975), iterations: bootstrapped.length };
}

function compareArms(results, mode) {
  const metrics = mode === 'live' ? [
    ['menu.frameInterval.meanMs', 'ms'],
    ['menu.frameInterval.p95Ms', 'ms'],
    ['combat.frameInterval.meanMs', 'ms'],
    ['combat.frameInterval.p95Ms', 'ms'],
    ['combat.frameInterval.p99Ms', 'ms'],
    ['combat.frameInterval.over17Pct', '%'],
    ['combat.frameInterval.over33_3Pct', '%'],
    ['combat.callbackCpu.p95Ms', 'ms'],
    ['combat.callbackCpu.p99Ms', 'ms'],
  ] : [
    ['menu.callbackCpu.meanMs', 'ms'],
    ['menu.callbackCpu.p95Ms', 'ms'],
    ['combat.callbackCpu.meanMs', 'ms'],
    ['combat.callbackCpu.p95Ms', 'ms'],
    ['combat.callbackCpu.p99Ms', 'ms'],
  ];
  return metrics.map(([key, unit], index) => {
    const baselineRuns = results.baseline.runs;
    const candidateRuns = results.candidate.runs;
    const pairs = baselineRuns.map((baseline, pair) => {
      const baselineValue = readPath(baseline, key);
      const candidateValue = readPath(candidateRuns[pair], key);
      return { pair: pair + 1, baselineValue, candidateValue, difference: candidateValue - baselineValue };
    });
    const differences = pairs.map((pair) => pair.difference);
    return {
      metric: key,
      unit,
      lowerIsBetter: true,
      baselineMedian: median(pairs.map((pair) => pair.baselineValue)),
      candidateMedian: median(pairs.map((pair) => pair.candidateValue)),
      medianPairedDifference: median(differences),
      bootstrap95CI: bootstrapMedianCI(differences, 20261210 + index),
      candidateWins: differences.filter((value) => normalizeDifference(value) < 0).length,
      ties: differences.filter((value) => normalizeDifference(value) === 0).length,
      pairs: pairs.length,
      twoSidedSignTestP: signTestP(differences),
      pairedDifferences: pairs,
    };
  });
}

function assignedCommit(args, index, isPair) {
  if (!isPair) return args.commit || null;
  return index === 0 ? args.baselineCommit : args.candidateCommit;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('Usage: node scripts/browser-bench.js --target TARGET.html [options]');
    console.log('   or: node scripts/browser-bench.js --ab BASELINE.html CANDIDATE.html [options]');
    console.log('Options: --mode fixed|live (default fixed) --headed (default headless) --repeat 15 --menu-frames 180 --combat-frames 300 --enemy-count 4 --scene-warmup-ms 1000 --combo-quest-probe --adventure-map mutated|sahara --seed 20261210 --gfx 2 --json out.json --commit SHA');
    console.log('--combo-quest-probe forces a 1-count active combo against a 3-count side quest; this isolates non-progressing combo-frame quest UI work during the normal combat sample.');
    console.log('A/B commit metadata: --baseline-commit SHA --candidate-commit SHA. Environment: NP_CHROMIUM_EXECUTABLE=/path/to/chromium and NP_CHROMIUM_ARGS=["--no-sandbox"].');
    console.log('Each repetition uses a fresh Chromium process. fixed mode manually steps callbacks at virtual 60 Hz; live mode measures game-loop native-rAF callback intervals and callback CPU. rAF timestamps are not compositor-presented FPS telemetry; use --mode live --headed for a focused on-screen desktop timing run.');
    return;
  }

  const targets = args.targets.map((value) => path.resolve(value));
  for (const target of targets) if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new Error(`target file not found: ${target}`);
  const sourceBundles = targets.map((target) => fs.readFileSync(target));
  const sourceHashes = sourceBundles.map((bundle) => crypto.createHash('sha256').update(bundle).digest('hex'));
  const bundles = args.comboQuestProbe ? sourceBundles.map((bundle) => Buffer.from(installComboQuestProbeHooks(bundle.toString('utf8')))) : sourceBundles;
  const hashes = bundles.map((bundle) => crypto.createHash('sha256').update(bundle).digest('hex'));
  const { server, baseURL } = await startServer(targets, bundles);
  const isPair = targets.length === 2;
  const labels = isPair ? ['baseline', 'candidate'] : ['target'];
  const perTarget = targets.map(() => []);
  const orders = [];
  try {
    for (let pair = 0; pair < args.repeat; pair++) {
      const order = isPair && pair % 2 ? [1, 0] : targets.map((_, index) => index);
      orders.push(order.map((index) => labels[index]));
      for (const index of order) {
        process.stdout.write(`  pair ${pair + 1}/${args.repeat} · ${labels[index]} · fresh Chromium\n`);
        perTarget[index].push(await measureOne(index, labels[index], args, baseURL));
      }
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  const environment = describeEnvironment();
  const results = {};
  for (let index = 0; index < labels.length; index++) {
    const label = labels[index];
    const runs = perTarget[index];
    results[label] = {
      path: targets[index],
      sourceSha256: sourceHashes[index],
      sha256: hashes[index],
      sourceCommit: assignedCommit(args, index, isPair),
      runs,
      menu: aggregateRuns(runs, 'menu'),
      combat: aggregateRuns(runs, 'combat'),
    };
  }
  const launchArgs = safeJsonArray(process.env.NP_CHROMIUM_ARGS, ['--no-sandbox', '--disable-dev-shm-usage']);
  const workloadLabel = args.adventureMap ? `normal Adventure (${args.adventureMap})` : 'hard Classic';
  const workloadWeather = expectedWeatherForMap(args.adventureMap);
  const reportProbeTimerMs = args.comboQuestProbe ? comboProbeTimerMs(args.combatFrames) : null;
  const comboProbeMethod = args.comboQuestProbe
    ? ` prepares a side quest target of 3 and arms combo count 1 with a ${reportProbeTimerMs} ms timer at the measurement boundary (max of 120,000 ms live timeout + 60,000 ms slack and configured combat-frame duration + 60,000 ms slack), validating actual combo state and 0/3 UI before and after capture;`
    : '';
  const report = {
    schema: 'neon-purge-chromium-frame-bench-v4',
    generatedAt: new Date().toISOString(),
    config: {
      mode: args.mode,
      headless: args.headless,
      repetitions: args.repeat,
      interleavedOrderPerPair: orders,
      seed: args.seed,
      viewport: args.viewport,
      deviceScaleFactor: args.deviceScaleFactor,
      difficulty: args.adventureMap ? 'normal' : 'hard',
      gameMode: args.adventureMap ? 'adventure' : 'classic',
      adventureMap: args.adventureMap,
      graphicsQuality: args.gfx,
      reducedMotion: false,
      screenShake: true,
      autoFire: false,
      fpsCap: 60,
      over33_3ThresholdMs: OVER_33_3_THRESHOLD_MS,
      pairedSignTieToleranceMs: TIE_TOLERANCE,
      weather: workloadWeather,
      boss: 'first catalogued variant',
      minimumNormalEnemiesBeforeBoss: args.enemyCount,
      enemySetup: args.mode === 'live' ? 'wait for natural in-game spawns' : 'natural spawns advanced by fixed 60 Hz steps',
      comboQuestProbe: args.comboQuestProbe ? {
        active: true,
        comboCount: 1,
        sideQuestTotal: 3,
        sideQuestProgress: 0,
        timerMs: reportProbeTimerMs,
        timerFormula: 'max(120000 ms live-capture timeout + 60000 ms slack, combatFrames * STEP_MS + 60000 ms slack)',
      } : null,
      comboProbeInstrumentation: args.comboQuestProbe ? 'benchmark-only hooks in __npQA; probe controls are detected during scene setup, then the quest/combo state is prepared and verified at both measurement boundaries; raw sourceSha256 and served bundle sha256 are recorded separately' : null,
      playerHealthOverride: {
        minimumHp: 100000000,
        minimumMaxHp: 100000000,
        appliedAt: ['before enemy ramp', 'after boss spawn'],
        order: 'raise maxHp before setting hp',
        limitation: 'The 100M health floor can hide small absolute losses in a percentage HUD; identical A/B overrides preserve comparative fairness but reduce HUD sensitivity.',
      },
      menuWarmupFrames: 60,
      menuFrames: args.menuFrames,
      combatWarmupMs: args.sceneWarmupMs,
      combatFrames: args.combatFrames,
      virtualStepMs: args.mode === 'fixed' ? STEP_MS : null,
      virtualStepPrecisionPolicy: args.mode === 'fixed' ? 'per-frame effective step is max(virtualStepMs, 1000/60 + Number.EPSILON * max(1, abs(current timestamp))); reject origins requiring a step above 17 ms' : null,
    },
    measurement: {
      primary: args.mode === 'live'
        ? 'native browser requestAnimationFrame timestamp intervals for the game loop; lower tail latency and fewer intervals >17 ms are better (17 ms tolerates timestamp quantization around nominal 60 Hz)'
        : 'performance.now() duration of each synchronous game-loop callback in Chromium, measured while fixed-stepping at 60 Hz virtual timestamps',
      secondary: args.mode === 'live'
        ? 'performance.now() duration of each game-loop callback'
        : 'none; native rAF delivery is not sampled in fixed mode',
      intervalThresholds: args.mode === 'live' ? { over17Ms: 17, over33_3Ms: OVER_33_3_THRESHOLD_MS } : null,
      pairedSignTieToleranceMs: TIE_TOLERANCE,
      callbackCpuTimingIncludesAdaptiveQualitySnapshot: false,
      callbackCpuTimingDefinition: 'performance.now() duration ends immediately after the game-loop callback returns and before the benchmark-only adaptive-quality snapshot',
      runElapsedTimeFieldDefinition: 'runElapsedSeconds is rounded wall-clock elapsed time from immediately after Chromium launch through capture and validation; it is not setup-only duration',
      playerHealthOverrideNote: 'Both A/B arms use the same minimum HP/maxHP of 100,000,000. This protects the spawn-ramp workload but makes small absolute losses too small to resolve in the percentage HUD (for example, 25 HP can still display as 100.0%).',
      comboProbeTimerMs: reportProbeTimerMs,
      comboProbeTimerFormula: args.comboQuestProbe ? 'max(120000 ms live-capture timeout + 60000 ms slack, combatFrames * STEP_MS + 60000 ms slack)' : null,
      methodology: args.mode === 'live'
        ? `A fresh ${args.headless ? 'headless' : 'headed'} Chromium process and browser context per repetition; the production game loop runs on native browser rAF; 60 native menu frames warmup; ${workloadLabel} combat with ${workloadWeather} weather, the first boss variant, and at least the requested normal-enemy count;${comboProbeMethod} actual weather is captured at scene setup and both measurement boundaries; interleaved A/B arm order; deterministic Math.random seed.`
        : `A fresh ${args.headless ? 'headless' : 'headed'} Chromium process and browser context per repetition; 60 virtual menu frames warmup; ${workloadLabel} combat with ${workloadWeather} weather, the first boss variant, and at least the requested normal-enemy count;${comboProbeMethod} actual weather is captured at scene setup and both measurement boundaries; interleaved A/B arm order; deterministic Math.random seed.`,
      limitations: args.mode === 'live'
        ? args.headless
          ? 'Native rAF callback intervals include headless-browser scheduling and software-renderer effects; they are not presented-frame/FPS telemetry and do not represent a physical display. Callback CPU includes JavaScript and canvas command submission; deferred paint, compositor/GPU execution after callback return, input latency, and battery use are not measured. This report is headless sandbox data, not a typical desktop baseline.'
          : 'Native rAF callback intervals from a visible, focused browser are an on-screen scheduling proxy, not proof of presented-frame FPS. WebGL renderer metadata is recorded when available; callback CPU includes JavaScript and canvas command submission, but compositor/GPU execution after callback return, physical presentation, input latency, and battery use are not measured.'
        : 'The game requestAnimationFrame loop is manually stepped; native rAF delivery intervals and display cadence are deliberately not measured. Canvas command submission is in the callback, but deferred paint, compositor, GPU execution, input latency, battery use, and physical-display FPS are not measured.',
      displayMeasurementNote: args.mode === 'live'
        ? args.headless ? 'Headless Chromium only; use --headed on the target desktop for an on-screen timing run.' : 'Run in a foreground window on the target desktop; record this browser/OS/GPU context alongside the report.'
        : 'Fixed mode controls virtual timestamps and is not a desktop frame-pacing measurement.',
      frameTimestampMeasures: args.mode === 'live' ? 'game-loop callback intervals, not confirmed compositor-presented frames' : null,
      frameIntervalDefinition: args.mode === 'live' ? 'differences between consecutive game-loop rAF timestamps; first sampled frame has no interval and is excluded' : null,
      browser: results[labels[0]].runs[0].browserVersion,
      userAgent: results[labels[0]].runs[0].userAgent,
      executablePath: process.env.NP_CHROMIUM_EXECUTABLE || null,
      launchArgs,
    },
    environment,
    results,
    comparison: isPair ? compareArms(results, args.mode) : null,
  };

  if (args.json) {
    const out = path.resolve(args.json);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  }
  for (const label of labels) {
    const result = results[label];
    console.log(`\n${label}: served bundle ${result.sha256}${result.sourceCommit ? ` (${result.sourceCommit})` : ''}`);
    if (result.sha256 !== result.sourceSha256) console.log(`  raw input HTML SHA-256: ${result.sourceSha256}`);
    if (args.comboQuestProbe) console.log('  active combo-quest probe: count 1 vs side target 3, zero progress expected throughout sample');
    console.log(`  menu callback mean / p95 / p99: ${result.menu.callbackCpu.medianRunMeanMs.toFixed(3)} / ${result.menu.callbackCpu.medianRunP95Ms.toFixed(3)} / ${result.menu.callbackCpu.medianRunP99Ms.toFixed(3)} ms (median of ${args.repeat} runs)`);
    console.log(`  combat callback mean / p95 / p99: ${result.combat.callbackCpu.medianRunMeanMs.toFixed(3)} / ${result.combat.callbackCpu.medianRunP95Ms.toFixed(3)} / ${result.combat.callbackCpu.medianRunP99Ms.toFixed(3)} ms (median of ${args.repeat} runs)`);
    if (result.combat.frameInterval) console.log(`  combat native rAF p95 / p99: ${result.combat.frameInterval.medianRunP95Ms.toFixed(3)} / ${result.combat.frameInterval.medianRunP99Ms.toFixed(3)} ms (median of ${args.repeat} runs)`);
    const jsErrors = result.runs.reduce((sum, run) => sum + run.browserErrors.pageErrors.length, 0);
    const consoleErrors = result.runs.reduce((sum, run) => sum + run.browserErrors.consoleErrors.length, 0);
    console.log(`  uncaught page errors: ${jsErrors}; console.error messages: ${consoleErrors}`);
  }
  if (isPair) {
    console.log('\npaired candidate − baseline (lower is better):');
    for (const row of report.comparison) {
      const ci = row.bootstrap95CI;
      const ciText = ci ? `${formatNumber(ci.low)}…${formatNumber(ci.high)} ${row.unit}` : 'not computed (need at least two pairs)';
      console.log(`  ${row.metric}: ${formatNumber(row.medianPairedDifference)} ${row.unit} (bootstrap 95% CI ${ciText}; ${row.candidateWins}/${row.pairs} candidate wins; sign-test p=${row.twoSidedSignTestP.toFixed(4)})`);
    }
  }
  if (args.json) console.log(`\nwrote ${args.json}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error && error.stack || error);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, compareArms, summarize, installComboQuestProbeHooks, comboProbeTimerMs, expectedWeatherForMap, fixedStepMsAtOrigin, initScript, LIVE_CAPTURE_TIMEOUT_MS, STEP_MS, OVER_33_3_THRESHOLD_MS };
