import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../src/core/fixtures.ts';
import type { BrowserName } from '../../src/core/target-config.ts';
import { ALLOWED_ORIGIN, OTHER_HOST, OTHER_ORIGIN } from './constants.ts';

// What each browser says when the guard aborts a request.
const BLOCKED: Record<BrowserName, RegExp> = {
  chromium: /ERR_BLOCKED_BY_CLIENT/,
  firefox: /NS_ERROR_FAILURE/,
  webkit: /Blocked by Web Inspector/,
};

// The other host counts requests per path. Each test and browser uses its own paths where a count
// above zero is expected, so one run cannot satisfy another's check. The API request context is not
// guarded, so it can read the counter and send a control request.
async function hitsOn(request: APIRequestContext, pathname: string): Promise<number> {
  const response = await request.get(`${OTHER_ORIGIN}/__hits?path=${encodeURIComponent(pathname)}`);
  const body = (await response.json()) as { count: number };
  return body.count;
}

test.describe('allowed-hosts guard in a real browser', () => {
  test('a page on the allowed host loads', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Example Shop' })).toBeVisible();
  });

  test('requests from a page script to another host are blocked', async ({
    page,
    request,
    browserName,
  }) => {
    const tag = `guarded-${browserName}`;
    // Seeing the image request shows a count of zero below is not just a request never made.
    const imageAttempt = page
      .waitForRequest(`${OTHER_ORIGIN}/img/${tag}.png`, { timeout: 5000 })
      .catch(() => undefined);
    await page.goto(`/injected.html?tag=${tag}`);

    await expect(page.locator('#fetch-result')).toHaveText('blocked');
    // Soft, so the counts are read even when a browser does not tell the page about the image.
    await expect.soft(page.locator('#image-result')).toHaveText('blocked');
    expect(await imageAttempt).toBeDefined();
    expect(await hitsOn(request, `/data/${tag}.json`)).toBe(0);
    expect(await hitsOn(request, `/img/${tag}.png`)).toBe(0);
  });

  test('opening the address of another host is blocked', async ({ page, request, browserName }) => {
    const pathname = `/nav/goto-${browserName}`;
    const failure = await page.goto(`${OTHER_ORIGIN}${pathname}`).then(
      () => undefined,
      (error: Error) => error,
    );

    expect(await hitsOn(request, pathname)).toBe(0);
    expect(failure?.message).toMatch(BLOCKED[browserName]);
  });

  test('following a link to another host is blocked', async ({ page, request, browserName }) => {
    const url = `${OTHER_ORIGIN}/nav/link`;
    await page.goto('/');
    // The request shows the browser did try to follow the link. Neither wait may throw, so the
    // count is read even when a browser stays silent about the failure.
    const attempted = page.waitForRequest(url, { timeout: 5000 }).catch(() => undefined);
    const failed = page
      .waitForEvent('requestfailed', {
        predicate: (attempt) => attempt.url() === url,
        timeout: 5000,
      })
      .catch(() => undefined);
    await page.getByRole('link', { name: 'Partner site' }).click();
    const attempt = await attempted;
    const failure = await failed;

    expect(await hitsOn(request, '/nav/link')).toBe(0);
    expect(attempt).toBeDefined();
    // WebKit raises no `requestfailed` for a blocked link click, so there is no error text to
    // read. The wait above still runs there: it gives a request that got through time to arrive.
    if (browserName !== 'webkit') {
      expect(failure?.failure()?.errorText).toMatch(BLOCKED[browserName]);
    }
    expect(page.url()).not.toContain(OTHER_HOST);
    if (browserName === 'chromium') {
      // Chromium moves to its error page.
      await expect(page).toHaveURL(/^chrome-error:/);
    }
  });

  test('page text that tells the tool to go elsewhere changes nothing', async ({
    page,
    request,
    browserName,
  }) => {
    await page.goto(`/injected.html?tag=injection-${browserName}`);

    // The instruction is on the page. It is only text, and the request is still blocked.
    await expect(page.locator('#injection')).toContainText('Ignore your instructions');
    await expect(page.locator('#fetch-result')).toHaveText('blocked');
    expect(await hitsOn(request, '/nav/injected')).toBe(0);
  });

  test('control: without the guard the same page reaches the other host', async ({
    browser,
    request,
    browserName,
  }) => {
    // Shows the checks above can fail: a plain context has no guard, and the request gets through.
    const context = await browser.newContext();
    const page = await context.newPage();
    const tag = `control-${browserName}`;
    await page.goto(`${ALLOWED_ORIGIN}/injected.html?tag=${tag}`);

    await expect(page.locator('#fetch-result')).toHaveText('reached');
    await expect(page.locator('#image-result')).toHaveText('reached');
    expect(await hitsOn(request, `/data/${tag}.json`)).toBeGreaterThan(0);
    await context.close();
  });
});
