import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/**
 * HoneyBee Learning Store — Phase 1 Read-Only Playwright Configuration
 *
 * • Serves the locally built Astro static site (`dist/`) on http://127.0.0.1:4321
 *   via `npx astro preview` — never hits the deployed public site.
 * • Runs sequentially (workers: 1) to protect the single shared Supabase project.
 * • Enforces HTML report, screenshots on failure, and traces on failure.
 */
export default defineConfig({
  testDir: __dirname,
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  outputDir: path.join(__dirname, 'reports', 'test-results'),
  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: path.join(__dirname, 'reports', 'html'),
        open: 'never',
      },
    ],
    [
      'json',
      {
        outputFile: path.join(__dirname, 'reports', 'results.json'),
      },
    ],
  ],
  use: {
    baseURL: 'http://localhost:4321',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
    ignoreHTTPSErrors: false,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  webServer: {
    command: 'node ./node_modules/astro/astro.js preview --host 127.0.0.1 --port 4321',
    cwd: repoRoot,
    url: 'http://localhost:4321/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'safety',
      testMatch: /security\/safety-guard\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'desktop',
      testIgnore: [/security\/safety-guard\.spec\.ts$/],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'tablet',
      testMatch: /regression\/.*\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 768, height: 1024 },
        isMobile: false,
        hasTouch: true,
      },
    },
    {
      name: 'mobile',
      testMatch: /(regression\/.*\.spec\.ts|customer\/navigation\.spec\.ts)$/,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
});
