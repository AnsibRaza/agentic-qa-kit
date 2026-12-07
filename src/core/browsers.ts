import { devices, type Project } from '@playwright/test';
import type { BrowserName } from './target-config.ts';

const DEVICE_NAMES: Record<BrowserName, string> = {
  chromium: 'Desktop Chrome',
  firefox: 'Desktop Firefox',
  webkit: 'Desktop Safari',
};

/** The Playwright project for one browser. Its name is the browser's, for `--project`. */
export function browserProject(name: BrowserName): Project {
  return { name, use: { ...devices[DEVICE_NAMES[name]] } };
}
