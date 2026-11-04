import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createTarget, validateTargetName } from './new-target.ts';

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

describe('createTarget', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'kit-target-'));
    mkdirSync(path.join(root, 'targets', '_template', 'tests'), { recursive: true });
    writeFileSync(path.join(root, 'targets', '_template', 'tests', 'seed.spec.ts'), 'seed');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('copies the template into targets/<name>', () => {
    const target = createTarget('shop', root);
    assert.equal(target, path.join(root, 'targets', 'shop'));
    assert.equal(readFileSync(path.join(target, 'tests', 'seed.spec.ts'), 'utf8'), 'seed');
  });

  it('creates target.config.json from the example in the template', () => {
    const template = path.join(root, 'targets', '_template');
    writeFileSync(path.join(template, 'target.config.example.json'), '{"tool":"playwright"}');
    const target = createTarget('shop', root);
    assert.equal(
      readFileSync(path.join(target, 'target.config.json'), 'utf8'),
      '{"tool":"playwright"}',
    );
  });

  it('works when the template has no config example', () => {
    const target = createTarget('shop', root);
    assert.equal(existsSync(path.join(target, 'target.config.json')), false);
  });

  it('skips generated report folders left in the template', () => {
    const generated = path.join(root, 'targets', '_template', 'playwright-report');
    mkdirSync(generated);
    writeFileSync(path.join(generated, 'index.html'), 'report');
    const target = createTarget('shop', root);
    assert.equal(existsSync(path.join(target, 'playwright-report')), false);
  });

  it('refuses to overwrite an existing target', () => {
    createTarget('shop', root);
    assert.throws(() => createTarget('shop', root), /already exists/);
  });

  it('fails clearly when the template is missing', () => {
    rmSync(path.join(root, 'targets', '_template'), { recursive: true });
    assert.throws(() => createTarget('shop', root), /Template not found/);
    assert.equal(existsSync(path.join(root, 'targets', 'shop')), false);
  });

  it('does not create anything for an invalid name', () => {
    assert.throws(() => createTarget('../escape', root), /Invalid target name/);
    assert.equal(existsSync(path.join(root, 'escape')), false);
  });
});
