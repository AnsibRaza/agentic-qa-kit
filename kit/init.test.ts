import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { exitCode, formatResults, runChecks, type Environment } from './init.ts';

let root: string;
let browser: string;

function write(relative: string, content = ''): void {
  const file = path.join(root, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function environment(overrides: Partial<Environment> = {}): Environment {
  return {
    nodeVersion: '22.1.0',
    browserPaths: { chromium: browser },
    hooksPath: '.husky/_',
    ...overrides,
  };
}

function addTarget(name: string, config?: unknown): void {
  write(`targets/${name}/README.md`);
  if (config !== undefined) {
    write(`targets/${name}/target.config.json`, JSON.stringify(config));
  }
}

function find(results: ReturnType<typeof runChecks>, text: string) {
  return results.find((result) => result.message.includes(text));
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'kit-init-'));
  browser = path.join(root, 'chromium.exe');
  write('package.json', JSON.stringify({ engines: { node: '>=20' } }));
  write('node_modules/@playwright/test/package.json', '{}');
  write('chromium.exe');
  for (const agent of ['planner', 'generator', 'healer']) {
    write(`.claude/agents/playwright-test-${agent}.md`);
  }
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('runChecks', () => {
  it('passes a complete setup and points to kit:new-target when there is no target', () => {
    const results = runChecks(root, environment());

    assert.deepEqual(
      results.map((result) => result.status),
      ['ok', 'ok', 'ok', 'ok', 'ok', 'info'],
    );
    assert.equal(results.at(-1)?.fix, 'npm run kit:new-target -- <name>');
    assert.equal(exitCode(results), 0);
  });

  describe('node', () => {
    it('fails when Node is older than the version in package.json', () => {
      write('package.json', JSON.stringify({ engines: { node: '>=22' } }));
      const result = runChecks(root, environment({ nodeVersion: '20.11.0' }))[0];

      assert.equal(result?.status, 'fail');
      assert.match(result?.message ?? '', /Node 20\.11\.0 is too old.*Node 22 or newer/);
    });

    it('falls back to Node 20 when package.json says nothing', () => {
      write('package.json', '{}');
      assert.equal(runChecks(root, environment({ nodeVersion: '20.0.0' }))[0]?.status, 'ok');
      assert.equal(runChecks(root, environment({ nodeVersion: '18.19.0' }))[0]?.status, 'fail');
    });
  });

  describe('dependencies and browser', () => {
    it('fails when dependencies are missing and skips the browser check', () => {
      rmSync(path.join(root, 'node_modules'), { recursive: true });
      const results = runChecks(root, environment());

      assert.equal(results[1]?.status, 'fail');
      assert.equal(results[1]?.fix, 'npm install');
      assert.equal(find(results, 'Chromium'), undefined);
      assert.equal(exitCode(results), 1);
    });

    it('warns when Chromium is not installed, without failing the run', () => {
      const results = runChecks(
        root,
        environment({ browserPaths: { chromium: path.join(root, 'missing') } }),
      );
      const result = find(results, 'Chromium');

      assert.equal(result?.status, 'warn');
      assert.match(result?.fix ?? '', /npx playwright install chromium/);
      assert.equal(exitCode(results), 0);
    });

    it('warns when Playwright cannot say where Chromium is', () => {
      const results = runChecks(root, environment({ browserPaths: {} }));
      assert.equal(find(results, 'Chromium')?.status, 'warn');
    });

    it('checks each browser the targets ask for, once', () => {
      addTarget('alpha', { browsers: ['webkit', 'firefox'] });
      addTarget('beta', { browsers: ['firefox'] });
      write('firefox.exe');
      const results = runChecks(
        root,
        environment({
          browserPaths: { chromium: browser, firefox: path.join(root, 'firefox.exe') },
        }),
      );
      const browsers = results.filter((result) => /is (not )?installed/.test(result.message));

      assert.deepEqual(
        browsers.map((result) => [result.status, result.message]),
        [
          ['ok', 'Firefox is installed'],
          ['warn', 'WebKit is not installed, so tests cannot run on it yet.'],
        ],
      );
      assert.equal(browsers[1]?.fix, 'npx playwright install webkit (a download)');
      assert.equal(exitCode(results), 0);
    });

    it('checks Chromium when the only target config does not load', () => {
      addTarget('shop', { browsers: ['safari'] });
      const results = runChecks(root, environment());

      assert.equal(find(results, 'Chromium')?.status, 'ok');
      assert.match(find(results, 'Target "shop"')?.message ?? '', /browsers entry "safari"/);
    });
  });

  describe('git hooks', () => {
    it('warns when the hooks are not active', () => {
      const result = find(runChecks(root, environment({ hooksPath: undefined })), 'hooks');
      assert.equal(result?.status, 'warn');
      assert.equal(result?.fix, 'npm run prepare');
    });

    it('warns when the hooks path points somewhere else', () => {
      assert.equal(
        find(runChecks(root, environment({ hooksPath: 'other' })), 'hooks')?.status,
        'warn',
      );
    });

    it('skips the check outside a git repository', () => {
      const result = find(runChecks(root, environment({ hooksPath: null })), 'hooks');
      assert.equal(result?.status, 'info');
      assert.equal(result?.fix, undefined);
    });
  });

  describe('agent definitions', () => {
    it('names the definition that is missing', () => {
      rmSync(path.join(root, '.claude', 'agents', 'playwright-test-healer.md'));
      const result = find(runChecks(root, environment()), 'agent definitions');

      assert.equal(result?.status, 'warn');
      assert.match(result?.message ?? '', /playwright-test-healer\.md/);
      assert.doesNotMatch(result?.message ?? '', /planner/);
    });
  });

  describe('targets', () => {
    it('accepts a target whose config loads', () => {
      addTarget('shop', { baseURL: 'https://shop.example', allowedHosts: ['shop.example'] });
      const results = runChecks(root, environment());

      assert.equal(find(results, 'Target "shop"')?.status, 'ok');
      assert.equal(find(results, 'No target yet'), undefined);
    });

    it('warns about a target without a config file', () => {
      addTarget('shop');
      const result = find(runChecks(root, environment()), 'Target "shop"');

      assert.equal(result?.status, 'warn');
      assert.match(result?.message ?? '', /no targets[\\/]shop[\\/]target\.config\.json/);
    });

    it('warns about the placeholder base URL', () => {
      addTarget('shop', { baseURL: 'https://your-system.example' });
      const result = find(runChecks(root, environment()), 'Target "shop"');

      assert.equal(result?.status, 'warn');
      assert.match(result?.message ?? '', /placeholder/);
    });

    it('shows the config error of a broken target', () => {
      addTarget('shop', { baseUrl: 'https://shop.example' });
      const result = find(runChecks(root, environment()), 'Target "shop"');

      assert.equal(result?.status, 'warn');
      assert.match(result?.message ?? '', /unknown setting "baseUrl"/);
    });

    it('ignores a BASE_URL set in the shell', () => {
      const before = process.env['BASE_URL'];
      process.env['BASE_URL'] = 'https://elsewhere.example';
      try {
        addTarget('shop', { baseURL: 'https://your-system.example' });
        assert.match(
          find(runChecks(root, environment()), 'Target "shop"')?.message ?? '',
          /placeholder/,
        );
      } finally {
        if (before === undefined) {
          delete process.env['BASE_URL'];
        } else {
          process.env['BASE_URL'] = before;
        }
      }
    });

    it('skips the template and hidden folders and lists targets in order', () => {
      addTarget('_template', { baseURL: 'https://your-system.example' });
      addTarget('.cache');
      addTarget('zeta', { baseURL: 'https://zeta.example' });
      addTarget('alpha', { baseURL: 'https://alpha.example' });
      const targets = runChecks(root, environment()).filter((result) =>
        result.message.startsWith('Target'),
      );

      assert.deepEqual(
        targets.map((result) => result.message),
        ['Target "alpha" config loads', 'Target "zeta" config loads'],
      );
    });
  });
});

describe('formatResults', () => {
  it('prints a tag per result and the fix under a warning or failure', () => {
    const lines = formatResults([
      { status: 'ok', message: 'Node 22.1.0' },
      {
        status: 'warn',
        message: 'Chromium is not installed.',
        fix: 'npx playwright install chromium',
      },
      { status: 'fail', message: 'Dependencies are not installed.', fix: 'npm install' },
      { status: 'info', message: 'No target yet.', fix: 'npm run kit:new-target -- <name>' },
    ]);

    assert.deepEqual(lines, [
      '[ok]   Node 22.1.0',
      '[warn] Chromium is not installed.',
      '       Fix: npx playwright install chromium',
      '[fail] Dependencies are not installed.',
      '       Fix: npm install',
      '[info] No target yet.',
      '       Next: npm run kit:new-target -- <name>',
    ]);
  });
});

describe('exitCode', () => {
  it('is 1 only when a check failed', () => {
    assert.equal(exitCode([{ status: 'fail', message: 'x' }]), 1);
    assert.equal(
      exitCode([
        { status: 'warn', message: 'x' },
        { status: 'info', message: 'y' },
      ]),
      0,
    );
    assert.equal(exitCode([]), 0);
  });
});
