import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { appendEvent, eventLogPath, validateEvent } from './events.ts';

const valid = {
  date: '2026-11-05T10:00:00.000Z',
  agent: 'generator',
  task: 'Generate checkout tests from plan',
  inputMode: 'requirements',
  outcome: 'edited',
  category: 'weak-assertion',
};

describe('validateEvent', () => {
  it('accepts a minimal event', () => {
    assert.deepEqual(validateEvent(valid), valid);
  });

  it('accepts optional fields and usage numbers', () => {
    const full = {
      ...valid,
      requirement: 'REQ-012',
      test: 'checkout.spec.ts',
      session: 'abc123',
      evidence: 'https://example.com/pull/4',
      note: 'Added a missing assertion',
      inputTokens: 1200,
      outputTokens: 300,
      costUsd: 0.04,
      iterations: 2,
    };
    assert.deepEqual(validateEvent(full), full);
  });

  const bad: Array<[string, Record<string, unknown>, RegExp]> = [
    ['unknown agent', { agent: 'tester' }, /agent must be one of/],
    ['unknown input mode', { inputMode: 'guess' }, /inputMode must be one of/],
    ['unknown outcome', { outcome: 'maybe' }, /outcome must be one of/],
    ['bad category', { category: 'Weak Assertion' }, /category must be lowercase/],
    ['empty task', { task: ' ' }, /task must be a non-empty string/],
    ['task over the limit', { task: 'x'.repeat(201) }, /at most 200/],
    ['multi-line note', { note: 'line one\nline two' }, /single line/],
    ['bad date', { date: 'yesterday' }, /ISO date/],
    ['negative number', { costUsd: -1 }, /zero or more/],
    ['number as text', { inputTokens: '12' }, /zero or more/],
    ['unknown field', { prompt: 'secret' }, /Unknown event field "prompt"/],
  ];
  for (const [name, change, message] of bad) {
    it(`rejects ${name}`, () => {
      assert.throws(() => validateEvent({ ...valid, ...change }), message);
    });
  }

  it('rejects a missing required field', () => {
    const withoutAgent: Record<string, unknown> = { ...valid };
    delete withoutAgent['agent'];
    assert.throws(() => validateEvent(withoutAgent), /agent must be one of/);
  });

  it('rejects non-objects', () => {
    assert.throws(() => validateEvent(null), /must be an object/);
    assert.throws(() => validateEvent([]), /must be an object/);
  });
});

describe('appendEvent', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'kit-events-'));
    mkdirSync(path.join(root, 'targets', 'shop'), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('appends one JSON line per event', () => {
    const file = appendEvent('shop', valid, root);
    appendEvent('shop', { ...valid, outcome: 'accepted' }, root);
    assert.equal(file, eventLogPath('shop', root));
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    assert.equal(lines.length, 2);
    assert.equal(JSON.parse(lines[1] ?? '').outcome, 'accepted');
  });

  it('writes nothing for an invalid event', () => {
    assert.throws(() => appendEvent('shop', { ...valid, agent: 'x' }, root), /agent must be/);
    assert.throws(() => readFileSync(eventLogPath('shop', root)), /ENOENT/);
  });

  it('refuses a target that does not exist', () => {
    assert.throws(() => appendEvent('missing', valid, root), /does not exist/);
  });

  it('refuses an invalid target name', () => {
    assert.throws(() => appendEvent('../escape', valid, root), /Invalid target name/);
  });
});
