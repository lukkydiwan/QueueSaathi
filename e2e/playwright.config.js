import { defineConfig } from '@playwright/test';

// Runs against a site that is already up: BASE_URL=https://… npm test
export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1280, height: 800 } }, grepInvert: /@slow/ },
    { name: 'phone', use: { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }, grepInvert: /@slow/ },
    { name: 'slow', use: { viewport: { width: 1280, height: 800 } }, grep: /@slow/ },
  ],
});
