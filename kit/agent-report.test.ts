import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { summarize } from '../src/core/event-summary.ts';
import type { AgentEvent } from '../src/core/events.ts';
import { parseArgs, renderScorecard, reportPath, writeReport } from './agent-report.ts';

const now = new Date('2026-11-05T12:00:00.000Z');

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

function render(events: AgentEvent[], problems: Array<{ line: number; message: string }> = []) {
  return renderScorecard('shop', summarize(events), problems, now);
}

describe('parseArgs', () => {
  it('takes the target name', () => {
    assert.deepEqual(parseArgs(['shop']), { target: 'shop' });
  });

  it('needs a target name', () => {
    assert.throws(() => parseArgs([]), /Give the target name/);
    assert.throws(() => parseArgs(['--agent']), /Give the target name/);
  });

  it('refuses extra arguments', () => {
    assert.throws(() => parseArgs(['shop', '--agent', 'planner']), /Unexpected argument "--agent"/);
  });
});

describe('renderScorecard', () => {
  it('shows outcomes with their sample size', () => {
    const text = render([
      event({ agent: 'planner', outcome: 'accepted' }),
      event({ agent: 'planner', outcome: 'edited' }),
      event({ agent: 'planner', outcome: 'accepted' }),
    ]);

    assert.match(text, /^# Agent scorecard: shop/);
    assert.match(text, /Generated 2026-11-05 from 3 logged events/);
    assert.match(text, /\| planner \| 3 \| 2 \| 1 \| 0 \| 67% of 3 \|/);
    assert.match(text, /\| requirements \| 3 \| 2 \| 1 \| 0 \| 67% of 3 \|/);
  });

  it('warns about a small sample and not about a larger one', () => {
    assert.match(render([event()]), /Small sample/);
    assert.doesNotMatch(render(Array.from({ length: 10 }, () => event())), /Small sample/);
  });

  it('says so when every result was accepted', () => {
    assert.match(render([event()]), /Every logged result was accepted/);
  });

  it('lists at most five problem categories, most frequent first', () => {
    const events = [
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((category) => event({ outcome: 'edited', category })),
      event({ outcome: 'rejected', category: 'f' }),
    ];
    const text = render(events);
    const rows = text.split('\n').filter((line) => /^\| [a-f] \|/.test(line));

    assert.equal(rows.length, 5);
    assert.match(rows[0] ?? '', /^\| f \| 1 \| 1 \| 2 \|/);
    assert.doesNotMatch(text, /\| e \|/);
  });

  it('shows only the usage numbers that were logged', () => {
    const text = render([
      event({ costUsd: 0.4, inputTokens: 12000, durationSeconds: 90, reviewMinutes: 6 }),
      event({ outcome: 'rejected', costUsd: 0.2 }),
    ]);

    assert.match(text, /\| Input tokens \| 12,000 \| 1 of 2 \|/);
    assert.match(text, /\| Cost \(USD\) \| \$0\.6000 \| 2 of 2 \|/);
    assert.match(text, /\| Agent time \| 1\.5 min \| 1 of 2 \|/);
    assert.match(text, /\| Review time \| 6 min \| 1 of 2 \|/);
    assert.doesNotMatch(text, /Output tokens/);
    assert.match(text, /Cost per accepted result: \$0\.6000/);
  });

  it('says so when no usage numbers were logged', () => {
    const text = render([event()]);
    assert.match(text, /No usage numbers logged yet/);
    assert.doesNotMatch(text, /Cost per accepted result/);
  });

  it('lists skipped lines at the end', () => {
    const text = render([event()], [{ line: 4, message: 'The line is not valid JSON.' }]);
    assert.match(text, /## Skipped log lines[\s\S]*- Line 4: The line is not valid JSON\./);
    assert.doesNotMatch(render([event()]), /Skipped log lines/);
  });

  it('handles a log with no valid events', () => {
    const text = render([], [{ line: 1, message: 'The line is not valid JSON.' }]);
    assert.match(text, /from 0 logged events/);
    assert.match(text, /No valid events yet/);
    assert.doesNotMatch(text, /## By agent/);
    assert.match(text, /Skipped log lines/);
  });

  it('is the same text for the same events and date', () => {
    const events = [event({ costUsd: 0.1 }), event({ outcome: 'rejected' })];
    assert.equal(render(events), render(events));
  });
});

describe('writeReport', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'agent-report-'));
    mkdirSync(path.join(root, 'targets', 'shop', 'logs'), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('writes the scorecard into the target and counts skipped lines', () => {
    writeFileSync(
      path.join(root, 'targets', 'shop', 'logs', 'events.jsonl'),
      `${JSON.stringify(event())}\n{broken\n`,
    );

    const { file, skipped } = writeReport('shop', root, now);

    assert.equal(file, reportPath('shop', root));
    assert.equal(skipped, 1);
    assert.match(readFileSync(file, 'utf8'), /Generated 2026-11-05 from 1 logged event\./);
  });

  it('replaces an earlier report', () => {
    const log = path.join(root, 'targets', 'shop', 'logs', 'events.jsonl');
    writeFileSync(log, `${JSON.stringify(event())}\n`);
    writeReport('shop', root, now);
    writeFileSync(log, `${JSON.stringify(event())}\n${JSON.stringify(event())}\n`);
    const { file } = writeReport('shop', root, now);

    assert.match(readFileSync(file, 'utf8'), /from 2 logged events/);
  });

  it('writes nothing when there is no log', () => {
    assert.throws(() => writeReport('shop', root, now), /No events logged for "shop" yet/);
    assert.equal(existsSync(reportPath('shop', root)), false);
  });

  it('rejects an invalid target name', () => {
    assert.throws(() => reportPath('../etc', root), /name/i);
  });
});
