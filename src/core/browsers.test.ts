import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { browserProject } from './browsers.ts';
import { SUPPORTED_BROWSERS } from './target-config.ts';

describe('browserProject', () => {
  for (const name of SUPPORTED_BROWSERS) {
    it(`runs the ${name} project on ${name}`, () => {
      const project = browserProject(name);

      assert.equal(project.name, name);
      const use = project.use as { defaultBrowserType?: string };
      assert.equal(use.defaultBrowserType, name);
    });
  }
});
