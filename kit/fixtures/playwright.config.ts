import { defineConfig } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserProject } from '../../src/core/browsers.ts';
import { SUPPORTED_BROWSERS } from '../../src/core/target-config.ts';
import { ALLOWED_HOST, ALLOWED_ORIGIN } from './constants.ts';

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const targetDir = path.join(kitRoot, 'targets', 'smoke');

// The shared fixtures read TARGET and the target's config. The smoke target is written here, in
// the gitignored targets/ folder, so nothing under targets/ is committed.
mkdirSync(targetDir, { recursive: true });
writeFileSync(
  path.join(targetDir, 'target.config.json'),
  `${JSON.stringify({ tool: 'playwright', baseURL: ALLOWED_ORIGIN, allowedHosts: [ALLOWED_HOST] }, null, 2)}\n`,
);
process.env['TARGET'] = 'smoke';
// A BASE_URL left over in the shell would replace the fixture app's address.
delete process.env['BASE_URL'];

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: path.join(targetDir, 'test-results'),
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: [['list']],
  use: { baseURL: ALLOWED_ORIGIN },
  projects: SUPPORTED_BROWSERS.map(browserProject),
  webServer: {
    command: 'npx tsx kit/fixtures/server.ts',
    cwd: kitRoot,
    url: ALLOWED_ORIGIN,
    // A server left over from an earlier run would keep its request counts.
    reuseExistingServer: false,
  },
});
