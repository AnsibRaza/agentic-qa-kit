import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  USAGE_FIELDS,
  readEvents,
  summarize,
  type LineProblem,
  type OutcomeCounts,
  type Summary,
  type UsageField,
} from '../src/core/event-summary.ts';
import { validateTargetName } from '../src/core/target-name.ts';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SMALL_SAMPLE = 10;
const MAX_PROBLEMS = 5;

export const USAGE = [
  'Usage: npm run agent:report -- <target>',
  '',
  'Reads targets/<target>/logs/events.jsonl and writes',
  'targets/<target>/reports/AGENT-SCORECARD.md.',
].join('\n');

const USAGE_LABELS: Record<UsageField, string> = {
  inputTokens: 'Input tokens',
  outputTokens: 'Output tokens',
  cacheReadTokens: 'Cache read tokens',
  cacheWriteTokens: 'Cache write tokens',
  costUsd: 'Cost (USD)',
  durationSeconds: 'Agent time',
  iterations: 'Loop iterations',
  reviewMinutes: 'Review time',
};

export function parseArgs(argv: string[]): { target: string } {
  const [target, ...rest] = argv;
  if (!target || target.startsWith('--')) {
    throw new Error('Give the target name.');
  }
  if (rest.length > 0) {
    throw new Error(`Unexpected argument "${rest[0]}".`);
  }
  return { target };
}

export function reportPath(target: string, root: string = defaultRoot): string {
  validateTargetName(target);
  return path.join(root, 'targets', target, 'reports', 'AGENT-SCORECARD.md');
}

function percent(counts: OutcomeCounts): string {
  return `${Math.round((counts.accepted / counts.total) * 100)}% of ${counts.total}`;
}

function outcomeTable(
  label: string,
  rows: Array<{ name: string; counts: OutcomeCounts }>,
): string[] {
  return [
    `| ${label} | Events | Accepted | Edited | Rejected | Accepted rate |`,
    '|---|---|---|---|---|---|',
    ...rows.map(
      ({ name, counts }) =>
        `| ${name} | ${counts.total} | ${counts.accepted} | ${counts.edited} | ${counts.rejected} | ${percent(counts)} |`,
    ),
  ];
}

function money(value: number): string {
  return `$${value.toFixed(value >= 1 ? 2 : 4)}`;
}

function formatUsage(field: UsageField, value: number): string {
  if (field === 'costUsd') {
    return money(value);
  }
  if (field === 'durationSeconds') {
    return `${(value / 60).toFixed(1)} min`;
  }
  if (field === 'reviewMinutes') {
    return `${Number(value.toFixed(1))} min`;
  }
  return Number(value.toFixed(2)).toLocaleString('en-US');
}

/** Builds the scorecard text. Pure, so the same events and date always give the same text. */
export function renderScorecard(
  target: string,
  summary: Summary,
  problems: readonly LineProblem[],
  now: Date = new Date(),
): string {
  const lines: string[] = [
    `# Agent scorecard: ${target}`,
    '',
    `Generated ${now.toISOString().slice(0, 10)} from ${summary.total} logged ${summary.total === 1 ? 'event' : 'events'}. ` +
      'Edit `logs/events.jsonl`, not this file, because the next run replaces it.',
    '',
    'Accepted means the result was used as produced, edited means it was used after changes, and ' +
      "rejected means it was thrown away. Each outcome is a person's decision.",
    '',
  ];

  if (summary.total < SMALL_SAMPLE) {
    lines.push(
      `> Small sample: fewer than ${SMALL_SAMPLE} events. Read the rates as anecdotes, not as trends.`,
      '',
    );
  }

  if (summary.total === 0) {
    lines.push('No valid events yet.', '');
  } else {
    lines.push(
      '## By agent',
      '',
      ...outcomeTable(
        'Agent',
        summary.byAgent.map(({ agent, counts }) => ({ name: agent, counts })),
      ),
      '',
      '## By input mode',
      '',
      ...outcomeTable(
        'Input mode',
        summary.byInputMode.map(({ inputMode, counts }) => ({ name: inputMode, counts })),
      ),
      '',
      '## Most common problems',
      '',
    );

    if (summary.problems.length === 0) {
      lines.push('Every logged result was accepted.', '');
    } else {
      lines.push(
        'Categories of edited and rejected results.',
        '',
        '| Category | Edited | Rejected | Total |',
        '|---|---|---|---|',
        ...summary.problems
          .slice(0, MAX_PROBLEMS)
          .map((p) => `| ${p.category} | ${p.edited} | ${p.rejected} | ${p.edited + p.rejected} |`),
        '',
      );
    }

    lines.push('## Usage and cost', '');
    const reported = USAGE_FIELDS.filter((field) => summary.usage[field].events > 0);
    if (reported.length === 0) {
      lines.push('No usage numbers logged yet.', '');
    } else {
      lines.push(
        'Totals cover only the events that logged each number.',
        '',
        '| Measure | Total | Events reporting |',
        '|---|---|---|',
        ...reported.map(
          (field) =>
            `| ${USAGE_LABELS[field]} | ${formatUsage(field, summary.usage[field].sum)} | ${summary.usage[field].events} of ${summary.total} |`,
        ),
        '',
      );
      if (summary.costPerAccepted !== undefined) {
        lines.push(
          `Cost per accepted result: ${money(summary.costPerAccepted)}, counting only events that logged a cost.`,
          '',
        );
      }
    }
  }

  if (problems.length > 0) {
    lines.push(
      '## Skipped log lines',
      '',
      'These lines were not counted. Fix or remove them in `logs/events.jsonl`.',
      '',
      ...problems.map((p) => `- Line ${p.line}: ${p.message}`),
      '',
    );
  }

  return lines.join('\n');
}

/** Reads a target's event log and writes its scorecard. Returns the file and what was skipped. */
export function writeReport(
  target: string,
  root: string = defaultRoot,
  now: Date = new Date(),
): { file: string; skipped: number } {
  const file = reportPath(target, root);
  const { events, problems } = readEvents(target, root);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, renderScorecard(target, summarize(events), problems, now), 'utf8');
  return { file, skipped: problems.length };
}

function main(): void {
  try {
    const { target } = parseArgs(process.argv.slice(2));
    const { file, skipped } = writeReport(target);
    console.log(`Wrote ${path.relative(defaultRoot, file)}`);
    if (skipped > 0) {
      console.warn(
        `${skipped} log ${skipped === 1 ? 'line was' : 'lines were'} skipped. See the end of the report.`,
      );
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
