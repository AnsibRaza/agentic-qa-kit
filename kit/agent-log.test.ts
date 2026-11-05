import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseArgs } from './agent-log.ts';

const now = new Date('2026-11-05T10:00:00.000Z');

describe('parseArgs', () => {
  it('reads the target, text flags and the current date', () => {
    const { target, event } = parseArgs(
      ['shop', '--agent', 'healer', '--input-mode', 'explore', '--task', 'Fix locator'],
      now,
    );
    assert.equal(target, 'shop');
    assert.deepEqual(event, {
      date: '2026-11-05T10:00:00.000Z',
      agent: 'healer',
      inputMode: 'explore',
      task: 'Fix locator',
    });
  });

  it('turns number flags into numbers', () => {
    const { event } = parseArgs(['shop', '--input-tokens', '1200', '--cost-usd', '0.04'], now);
    assert.equal(event['inputTokens'], 1200);
    assert.equal(event['costUsd'], 0.04);
  });

  it('lets --date replace the current date', () => {
    const { event } = parseArgs(['shop', '--date', '2026-01-02'], now);
    assert.equal(event['date'], '2026-01-02');
  });

  it('requires the target first', () => {
    assert.throws(() => parseArgs([], now), /target name first/);
    assert.throws(() => parseArgs(['--agent', 'healer'], now), /target name first/);
  });

  it('rejects an unknown option', () => {
    assert.throws(() => parseArgs(['shop', '--prompt', 'x'], now), /Unknown option --prompt/);
  });

  it('rejects a flag without a value', () => {
    assert.throws(() => parseArgs(['shop', '--agent'], now), /--agent needs a value/);
    assert.throws(() => parseArgs(['shop', '--agent', '--task', 'x'], now), /needs a value/);
  });

  it('rejects a number flag that is not a number', () => {
    assert.throws(() => parseArgs(['shop', '--iterations', 'two'], now), /must be a number/);
  });

  it('rejects a stray argument', () => {
    assert.throws(() => parseArgs(['shop', 'planner'], now), /Unexpected argument/);
  });
});
