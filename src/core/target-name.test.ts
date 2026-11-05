import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateTargetName } from './target-name.ts';

describe('validateTargetName', () => {
  for (const name of ['shop', 'my-app', 'app2', '1st-system']) {
    it(`accepts "${name}"`, () => {
      assert.doesNotThrow(() => validateTargetName(name));
    });
  }

  for (const name of ['', '_template', 'Shop', 'my app', '../escape', '-lead', 'a'.repeat(41)]) {
    it(`rejects "${name}"`, () => {
      assert.throws(() => validateTargetName(name), /Invalid target name/);
    });
  }
});
