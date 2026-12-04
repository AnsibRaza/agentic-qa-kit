import { expect, test as base } from '@playwright/test';
import { createRouteHandler } from './allowed-hosts.ts';
import { loadTargetConfig, type TargetConfig } from './target-config.ts';

interface KitFixtures {
  targetConfig: TargetConfig;
}

export const test = base.extend<KitFixtures>({
  // eslint-disable-next-line no-empty-pattern
  targetConfig: async ({}, use) => {
    const target = process.env['TARGET'];
    if (!target) {
      throw new Error('Set TARGET to a folder name under targets/.');
    }
    await use(loadTargetConfig(target));
  },

  // Aborts requests to hosts that are not in the target's allowedHosts.
  context: async ({ context, targetConfig, browserName }, use) => {
    if (targetConfig.allowedHosts.length > 0) {
      await context.route('**/*', createRouteHandler(targetConfig.allowedHosts, browserName));
    }
    await use(context);
  },
});

export { expect };
