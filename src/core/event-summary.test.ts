import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { AgentEvent } from './events.ts';
import { parseEvents, readEvents, summarize } from './event-summary.ts';

function event(overrides: Partial<AgentEvent> = {}): AgentEvent {
  return {
    date: '2026-11-05T10:00:00.000Z',
    agent: 'generator',
    task: 'Generate checkout tests',
    inputMode: 'requirements',
    outcome: 'accepted',
    category: 'checkout',
    ...overrides,
  };
}

describe('parseEvents', () => {
  it('reads one event per line and skips blank lines', () => {
    const content = `${JSON.stringify(event())}\n\n${JSON.stringify(event({ agent: 'healer' }))}\n`;
    const { events, problems } = parseEvents(content);
    assert.equal(events.length, 2);
    assert.equal(events[1]?.agent, 'healer');
    assert.deepEqual(problems, []);
  });

  it('reports a bad line by number and keeps the rest', () => {
    const content = [
      JSON.stringify(event()),
      '{not json',
      JSON.stringify({ agent: 'tester' }),
    ].join('\n');
    const { events, problems } = parseEvents(content);
    assert.equal(events.length, 1);
    assert.deepEqual(
      problems.map((p) => p.line),
      [2, 3],
    );
  });

  it('does not repeat the text of a broken line', () => {
    const { problems } = parseEvents('{"task": "secret page text"');
    assert.deepEqual(problems, [{ line: 1, message: 'The line is not valid JSON.' }]);
  });

  it('handles Windows line endings', () => {
    const content = `${JSON.stringify(event())}\r\n${JSON.stringify(event())}\r\n`;
    assert.equal(parseEvents(content).events.length, 2);
  });

  it('returns nothing for an empty log', () => {
    assert.deepEqual(parseEvents(''), { events: [], problems: [] });
  });
});

describe('readEvents', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'event-summary-'));
    mkdirSync(path.join(root, 'targets', 'shop', 'logs'), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('reads the log of a target', () => {
    writeFileSync(
      path.join(root, 'targets', 'shop', 'logs', 'events.jsonl'),
      `${JSON.stringify(event())}\n`,
    );
    assert.equal(readEvents('shop', root).events.length, 1);
  });

  it('explains when nothing has been logged yet', () => {
    assert.throws(() => readEvents('shop', root), /No events logged for "shop" yet/);
  });

  it('rejects an invalid target name', () => {
    assert.throws(() => readEvents('../etc', root), /name/i);
  });
});

describe('summarize', () => {
  it('counts outcomes by agent and input mode in a fixed order', () => {
    const summary = summarize([
      event({ agent: 'healer', inputMode: 'explore', outcome: 'rejected' }),
      event({ agent: 'planner', inputMode: 'explore', outcome: 'accepted' }),
      event({ agent: 'planner', inputMode: 'requirements', outcome: 'edited' }),
      event({ agent: 'planner', inputMode: 'requirements', outcome: 'accepted' }),
    ]);

    assert.equal(summary.total, 4);
    assert.deepEqual(
      summary.byAgent.map((row) => row.agent),
      ['planner', 'healer'],
    );
    assert.deepEqual(summary.byAgent[0]?.counts, {
      total: 3,
      accepted: 2,
      edited: 1,
      rejected: 0,
    });
    assert.deepEqual(
      summary.byInputMode.map((row) => row.inputMode),
      ['explore', 'requirements'],
    );
    assert.equal(summary.byInputMode[0]?.counts.total, 2);
  });

  it('leaves out agents and modes with no events', () => {
    const summary = summarize([event()]);
    assert.deepEqual(
      summary.byAgent.map((row) => row.agent),
      ['generator'],
    );
    assert.deepEqual(
      summary.byInputMode.map((row) => row.inputMode),
      ['requirements'],
    );
  });

  it('ranks problem categories by how often they were edited or rejected', () => {
    const summary = summarize([
      event({ outcome: 'edited', category: 'weak-assertion' }),
      event({ outcome: 'rejected', category: 'weak-assertion' }),
      event({ outcome: 'edited', category: 'brittle-locator' }),
      event({ outcome: 'accepted', category: 'checkout' }),
      event({ outcome: 'rejected', category: 'a-first-when-tied' }),
    ]);

    assert.deepEqual(summary.problems, [
      { category: 'weak-assertion', edited: 1, rejected: 1 },
      { category: 'a-first-when-tied', edited: 0, rejected: 1 },
      { category: 'brittle-locator', edited: 1, rejected: 0 },
    ]);
  });

  it('adds up only the usage numbers that were logged', () => {
    const summary = summarize([
      event({ inputTokens: 1000, outputTokens: 200, costUsd: 0.5 }),
      event({ inputTokens: 500 }),
      event(),
    ]);

    assert.deepEqual(summary.usage.inputTokens, { sum: 1500, events: 2 });
    assert.deepEqual(summary.usage.outputTokens, { sum: 200, events: 1 });
    assert.deepEqual(summary.usage.reviewMinutes, { sum: 0, events: 0 });
  });

  it('divides cost by accepted results among events that logged a cost', () => {
    const summary = summarize([
      event({ outcome: 'accepted', costUsd: 0.4 }),
      event({ outcome: 'rejected', costUsd: 0.2 }),
      event({ outcome: 'accepted' }),
    ]);

    assert.ok(summary.costPerAccepted !== undefined);
    assert.ok(Math.abs(summary.costPerAccepted - 0.6) < 1e-9);
  });

  it('gives no cost per accepted result without a logged cost or an accepted result', () => {
    assert.equal(summarize([event()]).costPerAccepted, undefined);
    assert.equal(
      summarize([event({ outcome: 'rejected', costUsd: 0.3 })]).costPerAccepted,
      undefined,
    );
  });

  it('handles an empty list', () => {
    const summary = summarize([]);
    assert.equal(summary.total, 0);
    assert.deepEqual(summary.byAgent, []);
    assert.deepEqual(summary.problems, []);
  });
});
