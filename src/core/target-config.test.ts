import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { loadTargetConfig } from './target-config.ts';

describe('loadTargetConfig', () => {
  let root: string;

  const write = (content: string): void => {
    writeFileSync(path.join(root, 'targets', 'shop', 'target.config.json'), content);
  };
  const load = (env: Record<string, string | undefined> = {}) =>
    loadTargetConfig('shop', { root, env });

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'kit-config-'));
    mkdirSync(path.join(root, 'targets', 'shop'), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('uses defaults when there is no config file', () => {
    assert.deepEqual(load(), { tool: 'playwright', allowedHosts: [], browsers: ['chromium'] });
  });

  it('reads a valid config', () => {
    write(
      JSON.stringify({
        tool: 'playwright',
        baseURL: 'https://shop.example.com',
        allowedHosts: ['Shop.Example.com', 'api.example.com'],
      }),
    );
    assert.deepEqual(load(), {
      tool: 'playwright',
      baseURL: 'https://shop.example.com',
      allowedHosts: ['shop.example.com', 'api.example.com'],
      browsers: ['chromium'],
    });
  });

  it('allows only the base URL host when allowedHosts is not set', () => {
    write(JSON.stringify({ baseURL: 'https://shop.example.com:8443/app' }));
    assert.deepEqual(load().allowedHosts, ['shop.example.com:8443']);
  });

  it('lets BASE_URL override the file', () => {
    write(JSON.stringify({ baseURL: 'https://shop.example.com' }));
    assert.equal(
      load({ BASE_URL: 'https://staging.example.com' }).baseURL,
      'https://staging.example.com',
    );
  });

  it('reads the listed browsers in order', () => {
    write(JSON.stringify({ browsers: ['webkit', 'chromium', 'firefox'] }));
    assert.deepEqual(load().browsers, ['webkit', 'chromium', 'firefox']);
  });

  it('rejects browsers that are not a list with at least one entry', () => {
    for (const browsers of [[], 'firefox', null]) {
      write(JSON.stringify({ browsers }));
      assert.throws(load, /browsers must be a list with at least one of/);
    }
  });

  it('rejects a browser it does not know, to catch typos', () => {
    write(JSON.stringify({ browsers: ['chromium', 'Firefox'] }));
    assert.throws(load, /browsers entry "Firefox" must be one of chromium, firefox, webkit/);
  });

  it('rejects a browser listed twice', () => {
    write(JSON.stringify({ browsers: ['firefox', 'chromium', 'firefox'] }));
    assert.throws(load, /browsers lists "firefox" more than once/);
  });

  it('rejects invalid JSON', () => {
    write('{ not json');
    assert.throws(load, /not valid JSON/);
  });

  it('rejects a file that is not an object', () => {
    write('[]');
    assert.throws(load, /must contain a JSON object/);
  });

  it('rejects an unknown setting, to catch typos', () => {
    write(JSON.stringify({ baseUrl: 'https://shop.example.com' }));
    assert.throws(load, /unknown setting "baseUrl"/);
  });

  it('rejects an unsupported tool', () => {
    write(JSON.stringify({ tool: 'cypress' }));
    assert.throws(load, /tool must be one of playwright/);
  });

  it('rejects a base URL that is not http or https', () => {
    write(JSON.stringify({ baseURL: 'ftp://shop.example.com' }));
    assert.throws(load, /must start with http/);
    write(JSON.stringify({ baseURL: 'not a url' }));
    assert.throws(load, /not a valid URL/);
  });

  it('rejects an allowed host written as a URL', () => {
    write(JSON.stringify({ allowedHosts: ['https://shop.example.com/'] }));
    assert.throws(load, /must be a host name/);
  });

  it('rejects a base URL host that is not allowed', () => {
    write(
      JSON.stringify({ baseURL: 'https://shop.example.com', allowedHosts: ['other.example.com'] }),
    );
    assert.throws(load, /not listed in allowedHosts/);
  });
});
