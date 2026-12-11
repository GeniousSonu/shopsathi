import { defineConfig, devices } from '@playwright/test';
// TEMP (journey screenshots) — delete after review.
export default defineConfig({
  testDir: './e2e',
  testMatch: /_journey.*\.spec\.ts/,
  outputDir: '/tmp/claude-1001/s/242054612984/scratchpad/pw-journey-out',
  timeout: 120_000,
  use: { baseURL: 'http://localhost:5199', actionTimeout: 8000, navigationTimeout: 15000 },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 5'], viewport: { width: 360, height: 800 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
});
