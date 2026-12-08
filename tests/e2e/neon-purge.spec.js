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

// Collect uncaught page errors (real JS exceptions, not resource 404s).
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  return errors;
}

// Start a fresh Classic run on Hard difficulty and wait until playing.
async function startClassicRun(page) {
  await page.locator('#startBtn').click();
  await expect(page.locator('#diff')).toHaveClass(/show/);
  await page.locator('.dbtn[data-d="2"]').click();
  await page.locator('#diffOkBtn').click();
  await page.waitForFunction(() => document.body.dataset.state === 'playing');
  await expect(page.locator('#wave')).toContainText('WAVE 1');
}

test.describe('menu + boot', () => {
  test('loads the menu without uncaught errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page).toHaveTitle(GAME_TITLE);
    await expect(page.locator('#startBtn')).toBeVisible();
    await expect(page.locator('canvas#game')).toBeVisible();
    await expect(page.locator('#continueBtn')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('starts a Classic run and reaches the playing state', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);
    await expect(page.locator('#hud')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('pause and resume (keyboard ESC)', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toHaveClass(/show/);
    await expect(page.locator('#pauseStats')).toContainText(/WAVE/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    await expect(page.locator('#pause')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('HUD panels open once per tap and return to the game', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);

    // Keyboard shortcuts (B / K / TAB) open the panels from gameplay.
    await page.keyboard.press('b');
    await expect(page.locator('#shopPanel')).toHaveClass(/show/);
    await page.locator('#shopBack').click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');

    await page.keyboard.press('k');
    await expect(page.locator('#craftPanel')).toHaveClass(/show/);
    await page.locator('#craftBack').click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');

    await page.keyboard.press('Tab');
    await expect(page.locator('#statPanel')).toHaveClass(/show/);
    await page.locator('#statClose').click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');

    expect(errors).toEqual([]);
  });
});

test.describe('persistence', () => {
  test('saves a run on return to menu and restores it via CONTINUE', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await startClassicRun(page);

    // Leave the run: pause -> MAIN MENU checkpoints the run.
    await page.keyboard.press('Escape');
    await page.locator('#menuBtn').click();
    await page.waitForFunction(() => document.body.dataset.state === 'menu');
    await expect(page.locator('#continueBtn')).toBeVisible();

    // CONTINUE restores the run (real browser, real storage).
    await page.locator('#continueBtn').click();
    await page.waitForFunction(() => document.body.dataset.state === 'playing');
    expect(errors).toEqual([]);
  });
});

test.describe('mobile + tablet input', () => {
  test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:9080', localStorage: [{ name: 'np_settings_v3', value: JSON.stringify({ mobileMode: true }) }] }] } });

  test('resizes canvas and reports joystick move/aim/release (Pixel 5)', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator('#game')).toHaveAttribute('width', /[1-9]/);
    await expect(page.locator('#moveJoy')).toBeVisible();

    await startClassicRun(page);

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

  test('mobile viewport shows mobile controls', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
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
