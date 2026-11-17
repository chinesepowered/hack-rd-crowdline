import { defineConfig } from '@playwright/test';

const PORT = 7475;

// The harness keeps one in-memory platform, so tests run one at a time and
// each starts with a reset. Every test runs on a phone and on a desktop.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone-390x844', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop-1280x800', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'pnpm harness',
    url: `http://127.0.0.1:${PORT}/__harness/state`,
    reuseExistingServer: false,
    env: { HARNESS_PORT: String(PORT) },
    timeout: 60_000,
  },
});
