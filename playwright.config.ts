import { defineConfig, devices } from '@playwright/test';
import { loadTargetConfig } from './src/core/target-config.ts';

const target = process.env.TARGET;
if (!target) {
  throw new Error('Set TARGET to a folder name under targets/, for example TARGET=_template');
}

const { baseURL } = loadTargetConfig(target);

export default defineConfig({
  testDir: `./targets/${target}/tests`,
  outputDir: `./targets/${target}/test-results`,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: `targets/${target}/playwright-report`, open: 'never' }],
  ],
  use: {
    ...(baseURL ? { baseURL } : {}),
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
