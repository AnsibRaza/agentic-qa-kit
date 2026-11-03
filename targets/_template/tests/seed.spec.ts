import { test } from '@playwright/test';

// The Planner, Generator and Healer agents run this test to set up the page
// before they explore the system or write and repair tests. Add any login or
// setup steps your system needs here.
test.describe('seed', () => {
  test('seed', async ({ page }) => {
    await page.goto('/');
  });
});
