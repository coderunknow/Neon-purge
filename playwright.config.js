// NEON PURGE — Playwright E2E configuration
// Runs against the production build (dist/) served locally.
//
// Local:  npm run build  &&  npm run e2e
// CI:     npm ci  ->  npx playwright install --with-deps chromium firefox webkit  ->  npm run build  ->  npm run e2e
//
// Browsers: Chromium, Firefox, WebKit on desktop; Chrome/Safari mobile;
// Pixel 5 and iPad Air for phone/tablet viewports.
//
// NOTE: Playwright must download browser binaries (cdn.playwright.dev). This
// works on GitHub Actions runners. In sandboxed/offline environments the
// download is blocked and E2E cannot run locally — see docs/TESTING.md.

const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Per-test ceiling. The game boots in well under a second; anything slower is
  // a hung engine, and a clear timeout beats a 25-minute job timeout.
  timeout: 60000,
  expect: { timeout: 15000 },
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:9080',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    ignoreHTTPSErrors: true,
  },
  webServer: {
    command: 'python3 -m http.server 9080 --directory dist',
    port: 9080,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
    launchTimeout: 30000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        },
      },
    },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'mobile-chrome', use: devices['Pixel 5'] },
    { name: 'mobile-safari', use: devices['iPhone 12'] },
    { name: 'tablet-ipad', use: devices['iPad Air'] },
  ],
});
