import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRouteHandler, isHostAllowed, type RouteLike } from './allowed-hosts.ts';

const hosts = ['shop.example.com', 'api.example.com:8443'];

describe('isHostAllowed', () => {
  it('allows a listed host over http and https', () => {
    assert.equal(isHostAllowed('https://shop.example.com/cart', hosts), true);
    assert.equal(isHostAllowed('http://shop.example.com/', hosts), true);
  });

  it('ignores the case of the host', () => {
    assert.equal(isHostAllowed('https://SHOP.example.com/', hosts), true);
  });

  it('blocks a host that is not listed', () => {
    assert.equal(isHostAllowed('https://evil.example.net/', hosts), false);
    assert.equal(isHostAllowed('https://shop.example.com.evil.net/', hosts), false);
  });

  it('treats the port as part of the host', () => {
    assert.equal(isHostAllowed('https://api.example.com:8443/v1', hosts), true);
    assert.equal(isHostAllowed('https://api.example.com/v1', hosts), false);
  });

  it('allows data, blob and about URLs, which never leave the browser', () => {
    assert.equal(isHostAllowed('data:text/plain;base64,aGk=', hosts), true);
    assert.equal(isHostAllowed('blob:https://shop.example.com/abc', hosts), true);
    assert.equal(isHostAllowed('about:blank', hosts), true);
  });

  it('blocks other protocols and unparseable URLs', () => {
    assert.equal(isHostAllowed('ftp://shop.example.com/file', hosts), false);
    assert.equal(isHostAllowed('not a url', hosts), false);
  });

  it('turns the guard off when the list is empty', () => {
    assert.equal(isHostAllowed('https://anything.example.org/', []), true);
  });
});

describe('createRouteHandler', () => {
  const fakeRoute = (url: string) => {
    const calls: string[] = [];
    const route: RouteLike = {
      request: () => ({ url: () => url }),
      continue: () => {
        calls.push('continue');
      },
      abort: (code) => {
        calls.push(`abort:${code}`);
      },
    };
    return { route, calls };
  };

  it('continues requests to allowed hosts', async () => {
    const { route, calls } = fakeRoute('https://shop.example.com/');
    await createRouteHandler(hosts, 'chromium')(route);
    assert.deepEqual(calls, ['continue']);
  });

  // WebKit treats `blockedbyclient` as a cancelled request and tells the page nothing.
  const abortCodes = [
    ['chromium', 'blockedbyclient'],
    ['firefox', 'blockedbyclient'],
    ['webkit', 'accessdenied'],
  ] as const;

  for (const [browserName, code] of abortCodes) {
    it(`aborts requests to other hosts with ${code} on ${browserName}`, async () => {
      const { route, calls } = fakeRoute('https://tracker.example.net/pixel');
      await createRouteHandler(hosts, browserName)(route);
      assert.deepEqual(calls, [`abort:${code}`]);
    });
  }
});
