import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent } from '../src/core/events.ts';

const TEXT_FLAGS: Record<string, string> = {
  date: 'date',
  agent: 'agent',
  task: 'task',
  'input-mode': 'inputMode',
  outcome: 'outcome',
  category: 'category',
  requirement: 'requirement',
  test: 'test',
  session: 'session',
  evidence: 'evidence',
  note: 'note',
};
const NUMBER_FLAGS: Record<string, string> = {
  'input-tokens': 'inputTokens',
  'output-tokens': 'outputTokens',
  'cache-read-tokens': 'cacheReadTokens',
  'cache-write-tokens': 'cacheWriteTokens',
  'cost-usd': 'costUsd',
  'duration-seconds': 'durationSeconds',
  iterations: 'iterations',
  'review-minutes': 'reviewMinutes',
};

export const USAGE = [
  'Usage: npm run agent:log -- <target> [options]',
  '',
  'Required:',
  '  --agent <planner|generator|healer|other>',
  '  --task "<what the agent did>"',
  '  --input-mode <explore|requirements|manual-cases|hybrid>',
  '  --outcome <accepted|edited|rejected>',
  '  --category <short-label>',
  '',
  'Optional:',
  '  --requirement --test --session --evidence --note --date',
  '  --input-tokens --output-tokens --cache-read-tokens --cache-write-tokens',
  '  --cost-usd --duration-seconds --iterations --review-minutes',
].join('\n');

export function parseArgs(
  argv: string[],
  now: Date = new Date(),
): { target: string; event: Record<string, unknown> } {
  const [target, ...rest] = argv;
  if (!target || target.startsWith('--')) {
    throw new Error('Give the target name first.');
  }

  const event: Record<string, unknown> = { date: now.toISOString() };
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i] ?? '';
    const value = rest[i + 1];
    if (!flag.startsWith('--')) {
      throw new Error(`Unexpected argument "${flag}".`);
    }
    const name = flag.slice(2);
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`${flag} needs a value.`);
    }
    const textKey = TEXT_FLAGS[name];
    const numberKey = NUMBER_FLAGS[name];
    if (textKey) {
      event[textKey] = value;
    } else if (numberKey) {
      const number = Number(value);
      if (value.trim() === '' || Number.isNaN(number)) {
        throw new Error(`${flag} must be a number.`);
      }
      event[numberKey] = number;
    } else {
      throw new Error(`Unknown option ${flag}.`);
    }
  }
  return { target, event };
}

function main(): void {
  try {
    const { target, event } = parseArgs(process.argv.slice(2));
    const file = appendEvent(target, event);
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    console.log(`Logged to ${path.relative(root, file)}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
