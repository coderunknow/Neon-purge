// NEON PURGE — Playwright E2E smoke tests
// Runs against the PRODUCTION BUILD (dist/) served by the configured webServer.
//
// These tests exercise real browser rendering: canvas, DOM panels, pointer
// and keyboard input, viewports, and console/page errors. They are NOT a
// substitute for the jsdom suite (test/neon-purge.js) which covers deep
// persistence logic; together they give logic + rendering coverage.
//
// Local (browsers installed):
//   npm run build && npm run e2e
// CI (GitHub Actions):
//   npm ci -> npx playwright install --with-deps chromium -> npm run build -> npm run e2e
//
// See docs/TESTING.md for the device matrix (emulation vs physical).

const { test, expect } = require('@playwright/test');

const GAME_TITLE = /NEON PURGE/;
// Bounded waits: CI caps each test at 30 s, so a hung panel or state must fail
// here with a diagnostic instead of hitting the test timeout silently.
const PANEL_WAIT_MS = 10000;

// Collect uncaught page errors (real JS exceptions, not resource 404s).
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  return errors;
}

// Start a fresh Classic run on Hard difficulty and wait until playing.
// #mMenu is wired through bindHoldButton(), which listens for pointerdown and
// calls setPointerCapture(). A synthetic click() does not reliably produce a
// trusted pointerdown with a captureable pointerId on WebKit, so drive the real
// pointer sequence the device would produce.
async function tapMobileMenu(page) {
  const box = await page.locator('#mMenu').boundingBox();
  if (!box) throw new Error('#mMenu is not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(50);
  await page.mouse.up();
}

async function startClassicRun(page) {
  await page.locator('#startBtn').click();
  await expect(page.locator('#diff')).toHaveClass(/show/);
  await page.locator('.dbtn[data-d="2"]').click();
  await page.locator('#diffOkBtn').click();
  await page.waitForFunction(() => document.body.dataset.state === 'playing');
  // data-state flips to 'playing' at frame 0 of a 1200 ms entry wipe, during
  // which the game still discards gameplay input (keys and panel openers).
  // Returning here made every following action race that window: ESC and B/K
  // were dropped and the test then waited forever for a panel that never
  // opened. Wait for the transition to actually release input.
  //
  // The transition advances with game delta time, so it finishes in ~1.2 s on an
  // idle machine but takes much longer when the runner is starved. A 10 s cap
  // here failed all retries on a contended WebKit job (11m27s total vs 4m40s on a
  // healthy one) while the identical commit passed on a quieter runner - it was
  // measuring CPU availability, not correctness. Give it the same budget as other
  // expectations and, on failure, report the transition state instead of an
  // opaque timeout.
  try {
    await page.waitForFunction(
      () => !!(window.__npQA && window.__npQA.isInputReady && window.__npQA.isInputReady()),
      null, { timeout: 30000 });
  } catch (err) {
    const diag = await page.evaluate(() => ({
      state: document.body.dataset.state,
      ready: !!(window.__npQA && window.__npQA.isInputReady && window.__npQA.isInputReady()),
      qa: !!window.__npQA,
    })).catch(() => '(page evaluate failed)');
    throw new Error(`input never became ready (${JSON.stringify(diag)}): ${err.message}`);
  }
  await expect(page.locator('#wave')).toContainText('WAVE 1');
}

// Snapshot of everything that decides whether a gameplay panel can open. Used
// only when a wait is about to fail, so the failure message says WHY instead of
// reporting an opaque "Expected pattern: /show/" timeout.
async function diagnose(page, panelSel) {
  return page.evaluate((sel) => {
    const el = sel ? document.querySelector(sel) : null;
    const pauseEl = document.getElementById('pause');
    return {
      state: document.body.dataset.state,
      panelClass: el ? el.className : '(missing)',
      pauseClass: pauseEl ? pauseEl.className : '(missing)',
      inputReady: !!(window.__npQA && window.__npQA.isInputReady && window.__npQA.isInputReady()),
      adLocked: !!(window.__cgInputLocked || window.__cgIsAdPlaying || window.__cgAdPending),
      activeElement: document.activeElement ? document.activeElement.tagName + '#' + document.activeElement.id : '(none)',
    };
  }, panelSel || null).catch(() => '(page evaluate failed)');
}

// Wait (bounded) until a panel is shown or hidden. A bare expect().toHaveClass
// reports only the regex, so on failure we attach the same diagnostic snapshot.
async function waitForPanel(page, panelSel, shown, reason) {
  try {
    await page.waitForFunction(([sel, want]) => {
      const el = document.querySelector(sel);
      return !!el && el.classList.contains('show') === want;
    }, [panelSel, shown], { timeout: PANEL_WAIT_MS });
  } catch (err) {
    const what = reason || (shown ? 'never opened' : 'never closed');
    throw new Error(`${panelSel} ${what} (${JSON.stringify(await diagnose(page, panelSel))}): ${err.message}`);
  }
}

// Bounded wait for data-state === 'playing', reporting the state if it never gets there.
async function waitForPlaying(page, panelSel) {
  try {
    await page.waitForFunction(() => document.body.dataset.state === 'playing', null, { timeout: PANEL_WAIT_MS });
  } catch (err) {
    throw new Error(`game never returned to playing (${JSON.stringify(await diagnose(page, panelSel))}): ${err.message}`);
  }
}

// Press a shortcut and assert the panel opens, with diagnostics on failure.
async function pressAndExpectPanel(page, shortcut, panelSel) {
  await page.keyboard.press(shortcut);
  await waitForPanel(page, panelSel, true, `did not open on "${shortcut}"`);
}

test.describe('menu + boot', () => {
  test('OS reduced-motion clamps CSS while a saved explicit OFF choice wins', async ({ page }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('body')).toHaveClass(/reduced-motion/);
    await expect(page.locator('#motionToggle')).toHaveAttribute('aria-pressed', 'true');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('body')).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('#motionToggle')).toHaveAttribute('aria-pressed', 'false');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('body')).toHaveClass(/reduced-motion/);
    const reducedTransitionSeconds = await page.locator('#startBtn').evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    expect(reducedTransitionSeconds).toBeLessThan(0.001);

    // Use the real control to persist the explicit choice. Setting localStorage
    // from the test and immediately reloading races the game's beforeunload save,
    // which correctly writes the still-active in-memory preference over it.
    await page.locator('#menuSettingsBtn').click();
    await expect(page.locator('#settings')).toHaveClass(/show/);
    await page.locator('#motionToggle').click();
    await expect(page.locator('body')).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('#motionToggle')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('np_settings_v3')).reduceMotion)).toBe(false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('body')).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('#motionToggle')).toHaveAttribute('aria-pressed', 'false');

    await page.reload();
    await expect(page.locator('body')).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('#motionToggle')).toHaveAttribute('aria-pressed', 'false');
    const normalTransitionSeconds = await page.locator('#startBtn').evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    expect(normalTransitionSeconds).toBeGreaterThan(0.001);
    expect(errors).toEqual([]);
  });

  test('loads the menu without uncaught errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page).toHaveTitle(GAME_TITLE);
    await expect(page.locator('#startBtn')).toBeVisible();
    await expect(page.locator('canvas#game')).toBeVisible();
    await expect(page.locator('#continueBtn')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('daily contract and achievement gallery render accessibly and localize', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator('#dailyContractPanel')).toBeVisible();
    await expect(page.locator('#dailyContractDate')).toHaveText(`UTC · ${new Date().toISOString().slice(0, 10)}`);
    await expect(page.locator('#dailyContractCountdown')).toHaveText(/^RESET IN · \d{2}h \d{2}m$/);
    await expect(page.getByRole('progressbar', { name: 'Daily contract progress' })).toHaveAttribute('aria-valuemax', /^\d+$/);
    const panel = page.locator('#achievementPanel');
    const toggle = page.locator('#achievementToggle');
    await expect(panel).toHaveClass(/collapsed/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#achievementBody .achievementRow')).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#achievementBody')).toHaveAttribute('aria-hidden', 'false');
    await expect(page.locator('#achievementBody .achievementRow')).toHaveCount(19);
    await expect(page.locator('#achievementBody .achievementStatus').first()).toHaveText(/LOCKED|UNLOCKED/);
    const waveProgress=page.locator('#achievementBody [data-achievement-id="wave5"] .achievementProgress');
    await expect(waveProgress).toHaveAttribute('aria-valuemax','5');
    await expect(waveProgress).toHaveAttribute('aria-valuenow','1');

    await page.locator('#menuSettingsBtn').click();
    await expect(page.locator('#settings')).toHaveClass(/show/);
    await page.locator('#langToggle').click();
    await expect(page.locator('#achievementTitle')).toContainText('THÀNH TỰU');
    await expect(page.locator('#dailyContractCountdown')).toContainText('LÀM MỚI SAU');
    await expect(waveProgress).toHaveAttribute('aria-label','NGƯỜI SỐNG SÓT TIẾN ĐỘ');
    await expect(page.locator('#achievementBody [data-achievement-id="first_strike"] .achievementCopy > strong + span')).toHaveText('Hạ gục mục tiêu đầu tiên');
    expect(errors).toEqual([]);
  });

  test('starts a Classic run and reaches the playing state', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);
    await expect(page.locator('#hud')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('ship-class choice applies to a fresh run and Continue restores the saved class', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    const scout=page.locator('.shipClassCard[data-ship-class="scout"]');
    await expect(page.locator('.shipClassCard')).toHaveCount(4);
    await expect(scout).toBeVisible();
    await scout.click();
    await expect(scout).toHaveAttribute('aria-pressed','true');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('np_settings_v3')).shipClass)).toBe('scout');

    await startClassicRun(page);
    await expect.poll(() => page.evaluate(() => window.__npQA.getPlayer().shipClass)).toBe('scout');
    const scoutStats=await page.evaluate(() => {
      const p=window.__npQA.getPlayer();return {maxHp:p.maxHp,speed:p.speed,magnet:p.magnetRange};
    });
    expect(scoutStats.maxHp).toBe(88);
    expect(scoutStats.speed).toBeCloseTo(4.012,10);
    expect(scoutStats.magnet).toBeCloseTo(195.5,10);

    const isTouch=await page.evaluate(() => matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window));
    if(isTouch)await tapMobileMenu(page);else await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toHaveClass(/show/);
    await page.locator('#menuBtn').click();
    await page.waitForFunction(() => document.body.dataset.state==='menu');
    await expect(page.locator('#continueBtn')).toBeVisible();
    await page.locator('#continueBtn').click();
    await waitForPlaying(page);
    await expect.poll(() => page.evaluate(() => window.__npQA.getPlayer().shipClass)).toBe('scout');
    expect(errors).toEqual([]);
  });

  test('best-run sharing falls back to selectable, localized summary text', async ({ page }) => {
    const errors=collectErrors(page);
    await page.addInitScript(() => {
      try{Object.defineProperty(navigator,'share',{configurable:true,value:undefined});}catch(_){try{navigator.share=undefined;}catch(__){}}
      try{Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});}catch(_){try{navigator.clipboard=undefined;}catch(__){}}
      try{document.execCommand=()=>false;}catch(_){}
    });
    await page.goto('/');
    await page.evaluate(() => window.__npQA.recordRunForTest({score:27182,wave:4,kills:19,time:95,mode:'classic',map:'mutated',difficulty:1,victory:false,shipClass:'engineer',cause:'laser'}));
    await page.locator('#menuSettingsBtn').click();
    await expect(page.locator('#settings')).toHaveClass(/show/);
    await page.locator('#langToggle').click();
    await page.locator('#settingsMenuBtn').click();
    await expect(page.locator('#settings')).not.toHaveClass(/show/);
    await page.locator('#runShareBtn').click();
    await expect(page.locator('#runShareFallback')).toBeVisible();
    await expect(page.locator('#runShareFallback')).toHaveValue(/LƯỢT CHƠI TỐT NHẤT/);
    await expect(page.locator('#runShareStatus')).toHaveText('CHỌN VĂN BẢN ĐỂ SAO CHÉP');
    await expect(page.locator('#runShareFallback')).toHaveAttribute('aria-label','Tóm tắt lượt chơi để sao chép');
    expect(errors).toEqual([]);
  });

  test('auto-fire hotkeys and target-priority settings stay in sync', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);
    const isTouch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window));
    if (isTouch) {
      await tapMobileMenu(page);
    } else {
      await page.keyboard.press('o');
      await page.keyboard.press('v');
      await expect.poll(() => page.evaluate(() => window.__npQA.getSettingsForTest())).toMatchObject({autoFire:true,autoTargetMode:'elite'});
      await page.keyboard.press('Escape');
    }
    await expect(page.locator('#pause')).toHaveClass(/show/);
    await page.locator('#pSettingsBtn').click();
    await expect(page.locator('#settings')).toHaveClass(/show/);
    const priority=page.locator('#autoTargetToggle');
    const before=isTouch?'TARGET: NEAREST':'TARGET: ELITE';
    const after=isTouch?'TARGET: ELITE':'TARGET: BOSS';
    await expect(priority).toHaveText(before);
    await priority.click();
    await expect(priority).toHaveText(after);
    const selected=isTouch?'elite':'boss';
    await expect.poll(() => page.evaluate(() => window.__npQA.getSettingsForTest().autoTargetMode)).toBe(selected);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('np_settings_v3')).autoTargetMode)).toBe(selected);
    expect(errors).toEqual([]);
  });

  test('pause and resume', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);
    // Touch devices ignore the keyboard by design; the mobile MENU button and
    // RESUME button are the equivalents there.
    const isTouch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window));
    if (isTouch) await tapMobileMenu(page);
    else await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toHaveClass(/show/);
    await expect(page.locator('#pauseStats')).toContainText(/WAVE/);
    if (isTouch) await page.locator('#resumeBtn').click();
    else await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await expect(page.locator('#pause')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('HUD panels open once per tap and return to the game', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);

    // Desktop uses the B / K / TAB shortcuts. On a touch device the game
    // deliberately ignores the keyboard (its keydown handler returns early when
    // mobileMode is set) and the HUD buttons replace them, so drive whichever
    // input the viewport actually has.
    const isTouch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window));
    // Desktop: B / K / TAB shortcuts from gameplay.
    // Touch: #hudBtns is hidden on purpose (body.mobile-mode #hudBtns{
    // display:none!important}) and panels are reached from the pause menu,
    // which is the documented mobile path (mMenu -> SHOP / STATS).
    // The game gives every button a damped spring that writes style.transform
    // each frame. Playwright's default click waits for the element to stop moving,
    // and on a starved WebKit runner the spring takes long enough to decay that
    // the stability check times out ("element is not stable") - the button was
    // there and clickable the whole time. These assertions are about panel state,
    // not pixel stability, so dispatch the click without the animation wait.
    const clickNow = async (sel) => {
      await page.locator(sel).click({ force: true, noWaitAfter: true });
    };
    const openDesktop = async (shortcut, panelSel, closeSel) => {
      await pressAndExpectPanel(page, shortcut, panelSel);
      await clickNow(closeSel);
      await waitForPanel(page, panelSel, false);
      await waitForPlaying(page, panelSel);
    };
    // Back-buttons differ by panel: shopBack restores the pause menu
    // (shopFrom==='pause'), while closeStatPanel() resumes play outright. So
    // assert only the common contract - the panel closes and the game is
    // playable again - and dismiss the pause menu if it is showing.
    const openTouch = async (pauseBtnSel, panelSel, closeSel) => {
      await tapMobileMenu(page);
      await waitForPanel(page, '#pause', true);
      await clickNow(pauseBtnSel);
      await waitForPanel(page, panelSel, true);
      await clickNow(closeSel);
      await waitForPanel(page, panelSel, false);
      // Panels opened from the pause menu return to it; only a panel opened
      // straight from gameplay resumes. Closing STATS used to leave
      // state='paused' with #pause hidden - a soft-lock on touch - which
      // closeStatPanel()/closeCraftPanel() now fix by restoring the menu.
      const paused = await page.locator('#pause').evaluate(el => el.classList.contains('show'));
      if (paused) await page.locator('#resumeBtn').click();
      await waitForPlaying(page, panelSel);
    };

    if (!isTouch) {
      await openDesktop('b', '#shopPanel', '#shopBack');
      await openDesktop('k', '#craftPanel', '#craftBack');
      await openDesktop('Tab', '#statPanel', '#statClose');
    } else {
      // The pause panel exposes SHOP and STATS (the craft panel is desktop
      // B/K/TAB only in this build), so exercise the two that exist.
      await openTouch('#shopBtn', '#shopPanel', '#shopBack');
      await openTouch('#pStatsBtn', '#statPanel', '#statClose');
    }

    expect(errors).toEqual([]);
  });
});

// The accessible + localized surfaces added in this audit are static-markup
// driven, but their RENDERED result (live-region text a screen reader would
// speak, seven painted history cells, a localized accessible name) is only
// observable in a real browser: jsdom never paints and the announcer depends on
// the accessibility tree rather than on DOM shape alone.
test.describe('accessibility + localization', () => {
  test('announcer, streak history and localized accessible names render', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');

    // A polite live region must exist and be painted-but-clipped: display:none or
    // visibility:hidden would remove it from the accessibility tree entirely.
    const announcer = page.locator('#npAnnouncer');
    await expect(announcer).toHaveAttribute('role', 'status');
    await expect(announcer).toHaveAttribute('aria-live', 'polite');
    await expect(announcer).toHaveAttribute('aria-atomic', 'true');
    const clipped = await announcer.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { clipPath: cs.clipPath, display: cs.display, visibility: cs.visibility };
    });
    expect(clipped.display).not.toBe('none');
    expect(clipped.visibility).not.toBe('hidden');
    // Engines serialize the shorthand differently (Blink/WebKit emit extra
    // offsets), so assert the technique rather than its exact spelling.
    expect(clipped.clipPath).toContain('inset');

    // The daily panel previously showed only a streak integer; it must now paint
    // the last seven UTC days, with exactly one cell marked as today.
    const cells = page.locator('#dailyContractStreakStrip .npStreakDay');
    await expect(cells).toHaveCount(7);
    await expect(page.locator('#dailyContractStreakStrip .npStreakDay.today')).toHaveCount(1);
    const dated = await cells.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label') || ''));
    expect(dated.filter((label) => /^\d{4}-\d{2}-\d{2} · (completed|not completed)/.test(label))).toHaveLength(7);

    // Static accessible names must resolve through the LANG tables. #minimap is
    // display:none on the menu by design, so assert the computed accessible name
    // rather than visibility.
    await expect(page.locator('#minimap')).toHaveAttribute('aria-label', 'Minimap showing enemy and boss positions');
    await expect(page.locator('#dailyContractProgressWrap')).toHaveAttribute('aria-label', 'Daily contract progress');
    expect(errors).toEqual([]);
  });

  test('Vietnamese localizes accessible names, the artifact codex and the streak strip', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.locator('#menuSettingsBtn').click();
    await expect(page.locator('#settings')).toHaveClass(/show/);
    await page.locator('#langToggle').click();

    // Accessible names, not just visible text.
    await expect(page.locator('#dailyContractProgressWrap')).toHaveAttribute('aria-label', 'Tiến độ nhiệm vụ hằng ngày');
    await expect(page.locator('#minimap')).toHaveAttribute('aria-label', 'Bản đồ nhỏ hiển thị vị trí kẻ địch và boss');
    const streakLabels = await page.locator('#dailyContractStreakStrip .npStreakDay')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label') || ''));
    expect(streakLabels.filter((label) => /(đã hoàn thành|chưa hoàn thành)/.test(label))).toHaveLength(7);

    // The artifact codex used to be fixed English innerHTML.
    await page.locator('#settingsMenuBtn').click();
    await page.locator('#menuArtifactBtn').click();
    await expect(page.locator('#artifactPanelTitle')).toHaveText('THÁNH VẬT');
    await expect(page.locator('#artifactGrid .artNm').first()).toHaveText('LÕI ĐỘT BIẾN');
    await expect(page.locator('#artifactProgress')).toContainText('đã mở');
    await expect(page.locator('#artifactGrid .artState').first()).toHaveText('CHƯA MỞ');
    expect(errors).toEqual([]);
  });
});

test.describe('persistence', () => {
  test('saves a run on return to menu and restores it via CONTINUE', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);

    // Leave the run: pause -> MAIN MENU checkpoints the run. Touch viewports
    // ignore the keyboard by design, so use the on-screen pause button there.
    const isTouch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window));
    // #mMenu is the in-game mobile MENU button; it pauses (bindHoldButton).
    if (isTouch) await tapMobileMenu(page);
    else await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toHaveClass(/show/);
    await page.locator('#menuBtn').click();
    await page.waitForFunction(() => document.body.dataset.state === 'menu');
    await expect(page.locator('#continueBtn')).toBeVisible();

    // CONTINUE restores the run (real browser, real storage).
    await page.locator('#continueBtn').click();
    await waitForPlaying(page);
    expect(errors).toEqual([]);
  });
});

test.describe('mobile + tablet input', () => {
  test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:9080', localStorage: [{ name: 'np_settings_v3', value: JSON.stringify({ mobileMode: true }) }] }] } });

  test('resizes canvas and reports joystick move/aim/release (Pixel 5)', async ({ page }) => {
    const errors = collectErrors(page);
    // Wait for boot to finish: data-state is set by syncUIState() on the first
    // frame, and the mobile controls are CSS-hidden while state === 'menu'
    // (body[data-state="menu"] #mobileUI { display: none !important }).
    // Asserting visibility before the run starts asserts the menu, where the
    // controls are intentionally hidden.
    await page.goto('/');
    await page.waitForFunction(() => document.body.dataset.state === 'menu');
    await expect(page.locator('#game')).toHaveAttribute('width', /[1-9]/);

    await startClassicRun(page);
    await expect(page.locator('#moveJoy')).toBeVisible();

    const moveJoy = page.locator('#moveJoy');
    const box = await moveJoy.boundingBox();
    expect(box).not.toBeNull();

    // Drive the stick through real pointer events, then release.
    await page.evaluate(({ cx, cy, tx, ty }) => {
      const el = document.getElementById('moveJoy');
      const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 42, clientX: cx, clientY: cy, pointerType: 'touch' });
      const move = new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 42, clientX: tx, clientY: ty, pointerType: 'touch' });
      const up = new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 42, clientX: tx, clientY: ty, pointerType: 'touch' });
      el.dispatchEvent(down);
      el.dispatchEvent(move);
      el.dispatchEvent(up);
    }, { cx: box.x + 10, cy: box.y + 10, tx: box.x + 90, ty: box.y + 10 });

    const mobile = await page.evaluate(() => window.__npQA.getMobile());
    expect(mobile && mobile.moveX === 0 && mobile.moveY === 0).toBe(true); // stick released → input cleared

    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    expect(errors).toEqual([]);
  });

  test('mobile viewport hides the PC control bar and shows mobile controls in-game', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.waitForFunction(() => document.body.dataset.state === 'menu');

    // At the menu the mobile controls are deliberately hidden by CSS
    // (body[data-state="menu"] #mobileUI { display: none !important }), and the
    // PC-only HUD button bar must never be shown in mobile mode.
    await expect(page.locator('#hudBtns')).toBeHidden();
    await expect(page.locator('body')).toHaveClass(/mobile-mode/);

    // During a run the mobile controls replace them.
    await startClassicRun(page);
    await expect(page.locator('#mobileUI')).toBeVisible();
    await expect(page.locator('#hudBtns')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test.describe('tablet viewport', () => {
  test('renders the menu and HUD without clipping errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator('#startBtn')).toBeVisible();
    await startClassicRun(page);
    await expect(page.locator('#bossBar')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test.describe('performance (real browser frame timing)', () => {
  test('maintains consistent frame times during combat (Chromium/Firefox/WebKit)', async ({ page }) => {
    // This test deliberately measures a starved environment, so it is the one
    // place where the runner being slow is expected, not a failure. The default
    // 30 s budget covers startClassicRun (~1.2 s of transition on an idle
    // machine) plus an 8 s in-page sample - which a contended WebKit job cannot
    // fit, timing out before any assertion runs. Give it room to collect the
    // sample it is designed to tolerate.
    test.setTimeout(90000);
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);

    // Measure frame times over ~8 seconds of real gameplay.
    // The game uses requestAnimationFrame; we sample timestamps from inside
    // the page to avoid Playwright IPC overhead per frame.
    const frameStats = await page.evaluate(() => {
      return new Promise((resolve) => {
        const samples = [];
        const targetFrames = 240; // ~4 seconds at 60fps
        // Headless WebKit on a shared CI runner can throttle rAF hard enough
        // that 240 frames take far longer than the test timeout. Stop after
        // 8 s of wall clock and resolve with whatever was collected; the
        // assertions below only require a usable sample.
        const deadline = performance.now() + 8000;
        let last = performance.now();

        function tick(now) {
          if (samples.length >= targetFrames || now > deadline) {
            resolve(samples);
            return;
          }
          const dt = now - last;
          last = now;
          if (dt > 0) samples.push(dt);
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
    });
    // Software-rendered WebKit on a shared runner can be an order of magnitude
    // slower than Firefox/Chromium (observed: ~2 fps, 17 frames in 8 s), so an
    // absolute frame count is a machine benchmark, not a product assertion.
    // Require only a usable sample; the per-frame budgets below carry the real
    // signal (and are strict on a developer machine).
    expect(frameStats.length).toBeGreaterThan(5);

    const sorted = [...frameStats].sort((a, b) => a - b);
    const mean = frameStats.reduce((a, b) => a + b, 0) / frameStats.length;
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    const p99 = sorted[Math.floor(sorted.length * 0.99)];
    const max = sorted[sorted.length - 1];
    const jankFrames = frameStats.filter((dt) => dt > 16.67).length;

    console.log(
      `Frame timing (n=${frameStats.length}): mean=${mean.toFixed(2)}ms ` +
      `p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms p99=${p99.toFixed(2)}ms ` +
      `max=${max.toFixed(2)}ms jank(${jankFrames} frames >16.67ms)`
    );

    // Frame-time thresholds depend on the machine, not just the code. A shared
    // GitHub runner (especially the WebKit and Firefox builds) regularly misses
    // a 16.67 ms deadline while other jobs are competing for CPU, so the strict
    // thresholds only make sense on a dedicated, idle machine.
    //
    // CI therefore asserts only what is engine-independent: the loop keeps
    // producing frames, no frame is catastrophic, and the page raises no errors.
    // Local runs (developer machine) still enforce the tight budgets.
    const isCI = !!process.env.CI;
    if (isCI) {
      // Absolute frame times on a shared, software-rendered runner measure the
      // runner, not the game: headless WebKit has been observed at ~2 fps, so
      // its *median* frame is already ~500 ms. Assert the property that is
      // engine-independent — a single pathological stall relative to this
      // engine's own typical frame. A broken loop or a runaway GC shows up as
      // one frame an order of magnitude worse than the median.
      expect(max).toBeLessThan(Math.max(1000, p50 * 10));
    } else {
      // No more than 1% of frames may exceed 16.67ms (one 60fps frame budget).
      expect(jankFrames / frameStats.length).toBeLessThan(0.01);
      // p99 should be well under 33ms (two frames) to avoid visible stutter.
      expect(p99).toBeLessThan(33);
    }
    expect(errors).toEqual([]);
  });
});

test.describe('run archive + keyboard retry', () => {
  test('a completed run is archived and R retries from the settled death screen', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);
    await page.evaluate(() => {
      window.__npQA.clearRunArchiveForTest();
      window.__npQA.setScoreForTest(4321);
      window.__npQA.dieForTest();
    });
    await expect(page.locator('#deathOverlay')).toHaveClass(/show/);
    await expect(page.locator('#deathStats')).toContainText('ARCHIVE RANK');
    expect(await page.evaluate(() => window.__npQA.getLastRunRank())).toBe(1);
    expect(await page.locator('#runArchiveBody .archRow').count()).toBe(1);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('np_run_archive_v1') || '[]'));
    expect(stored.length).toBe(1);
    expect(stored[0].score).toBe(4321);

    // R is deliberately ignored during the 1200 ms death wipe. Wait on the
    // game's own transition state: a software-rendered runner can take many
    // wall-clock seconds to advance those 1200 ms of game time.
    await page.waitForFunction(() => {
      const t = window.__npQA && window.__npQA.getTransitionState();
      return !!t && t.timer <= 0 && !t.hold;
    }, null, { timeout: 30000 });
    await page.keyboard.press('r');
    await page.waitForFunction(() => document.body.dataset.state === 'playing', null, { timeout: 30000 });
    expect(await page.evaluate(() => window.__npQA.getLastRunRank())).toBe(0);
    expect(errors).toEqual([]);
  });
});
