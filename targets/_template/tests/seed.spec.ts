import { test } from '../../../src/core/fixtures.ts';

// The Planner, Generator and Healer agents run this test to set up the page
// before they explore the system or write and repair tests. Add any login or
// setup steps your system needs here. Import test and expect from the shared
// fixtures, as above, so every test gets the target config and the host guard.
test.describe('seed', () => {
  test('seed', async ({ page }) => {
    await page.goto('/');
  });
});
