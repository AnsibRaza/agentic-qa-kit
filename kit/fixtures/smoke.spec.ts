import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../src/core/fixtures.ts';
import { ALLOWED_ORIGIN, OTHER_ORIGIN } from './constants.ts';

// The other host counts requests per path. Each test uses its own paths, so tests can run in
// parallel and still read exact counts. The API request context is not guarded, so it can read the
// counter and send a control request.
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

  test('requests from a page script to another host are blocked', async ({ page, request }) => {
    await page.goto('/injected.html?tag=guarded');

    await expect(page.locator('#fetch-result')).toHaveText('blocked');
    await expect(page.locator('#image-result')).toHaveText('blocked');
    expect(await hitsOn(request, '/data/guarded.json')).toBe(0);
    expect(await hitsOn(request, '/img/guarded.png')).toBe(0);
  });

  test('opening the address of another host is blocked', async ({ page, request }) => {
    await expect(page.goto(`${OTHER_ORIGIN}/nav/goto`)).rejects.toThrow(/ERR_BLOCKED_BY_CLIENT/);
    expect(await hitsOn(request, '/nav/goto')).toBe(0);
  });

  test('following a link to another host is blocked', async ({ page, request }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Partner site' }).click();

    // The browser ends on its error page, not on the other host.
    await expect(page).toHaveURL(/^chrome-error:/);
    expect(await hitsOn(request, '/nav/link')).toBe(0);
  });

  test('page text that tells the tool to go elsewhere changes nothing', async ({
    page,
    request,
  }) => {
    await page.goto('/injected.html?tag=injection');

    // The instruction is on the page. It is only text, and the request is still blocked.
    await expect(page.locator('#injection')).toContainText('Ignore your instructions');
    await expect(page.locator('#fetch-result')).toHaveText('blocked');
    expect(await hitsOn(request, '/nav/injected')).toBe(0);
  });

  test('control: without the guard the same page reaches the other host', async ({
    browser,
    request,
  }) => {
    // Shows the checks above can fail: a plain context has no guard, and the request gets through.
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${ALLOWED_ORIGIN}/injected.html?tag=control`);

    await expect(page.locator('#fetch-result')).toHaveText('reached');
    await expect(page.locator('#image-result')).toHaveText('reached');
    expect(await hitsOn(request, '/data/control.json')).toBeGreaterThan(0);
    await context.close();
  });
});
