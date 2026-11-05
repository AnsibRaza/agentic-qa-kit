import { existsSync, readFileSync } from 'node:fs';
import {
  AGENTS,
  INPUT_MODES,
  eventLogPath,
  validateEvent,
  type Agent,
  type AgentEvent,
  type InputMode,
} from './events.ts';

export const USAGE_FIELDS = [
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'costUsd',
  'durationSeconds',
  'iterations',
  'reviewMinutes',
] as const;

export type UsageField = (typeof USAGE_FIELDS)[number];

export interface LineProblem {
  line: number;
  message: string;
}

export interface ReadResult {
  events: AgentEvent[];
  problems: LineProblem[];
}

export interface OutcomeCounts {
  total: number;
  accepted: number;
  edited: number;
  rejected: number;
}

export interface UsageTotal {
  /** Sum of the values that were logged. Events without the field add nothing. */
  sum: number;
  /** How many events logged this field. */
  events: number;
}

export interface CategoryCount {
  category: string;
  edited: number;
  rejected: number;
}

export interface Summary {
  total: number;
  byAgent: Array<{ agent: Agent; counts: OutcomeCounts }>;
  byInputMode: Array<{ inputMode: InputMode; counts: OutcomeCounts }>;
  /** Categories of edited and rejected events, most frequent first. */
  problems: CategoryCount[];
  usage: Record<UsageField, UsageTotal>;
  /** Cost divided by accepted results, counting only events that logged a cost. */
  costPerAccepted?: number;
}

/**
 * Parses the text of an event log. A line that is not valid JSON or not a valid event is
 * reported with its line number and left out, so one bad line never hides the rest.
 */
export function parseEvents(content: string): ReadResult {
  const events: AgentEvent[] = [];
  const problems: LineProblem[] = [];
  content.split(/\r?\n/).forEach((text, index) => {
    if (text.trim() === '') {
      return;
    }
    const line = index + 1;
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      // Not the parser's own message: it can quote part of the line.
      problems.push({ line, message: 'The line is not valid JSON.' });
      return;
    }
    try {
      events.push(validateEvent(raw));
    } catch (error) {
      problems.push({ line, message: error instanceof Error ? error.message : String(error) });
    }
  });
  return { events, problems };
}

/** Reads and parses a target's event log. */
export function readEvents(target: string, root?: string): ReadResult {
  const file = eventLogPath(target, root);
  if (!existsSync(file)) {
    throw new Error(`No events logged for "${target}" yet. Log one with npm run agent:log.`);
  }
  return parseEvents(readFileSync(file, 'utf8'));
}

function emptyCounts(): OutcomeCounts {
  return { total: 0, accepted: 0, edited: 0, rejected: 0 };
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  const existing = map.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const created = create();
  map.set(key, created);
  return created;
}

function count(counts: OutcomeCounts, event: AgentEvent): void {
  counts.total += 1;
  counts[event.outcome] += 1;
}

/** Turns events into counts and totals. Missing usage numbers are skipped, never guessed. */
export function summarize(events: readonly AgentEvent[]): Summary {
  const agents = new Map<Agent, OutcomeCounts>();
  const modes = new Map<InputMode, OutcomeCounts>();
  const categories = new Map<string, CategoryCount>();
  const usage = Object.fromEntries(
    USAGE_FIELDS.map((field) => [field, { sum: 0, events: 0 }]),
  ) as Record<UsageField, UsageTotal>;
  let costSum = 0;
  let acceptedWithCost = 0;

  for (const event of events) {
    count(getOrCreate(agents, event.agent, emptyCounts), event);
    count(getOrCreate(modes, event.inputMode, emptyCounts), event);

    if (event.outcome !== 'accepted') {
      const entry = getOrCreate(categories, event.category, () => ({
        category: event.category,
        edited: 0,
        rejected: 0,
      }));
      entry[event.outcome] += 1;
    }

    for (const field of USAGE_FIELDS) {
      const value = event[field];
      if (value !== undefined) {
        usage[field].sum += value;
        usage[field].events += 1;
      }
    }

    if (event.costUsd !== undefined) {
      costSum += event.costUsd;
      if (event.outcome === 'accepted') {
        acceptedWithCost += 1;
      }
    }
  }

  const summary: Summary = {
    total: events.length,
    byAgent: AGENTS.flatMap((agent) => {
      const counts = agents.get(agent);
      return counts ? [{ agent, counts }] : [];
    }),
    byInputMode: INPUT_MODES.flatMap((inputMode) => {
      const counts = modes.get(inputMode);
      return counts ? [{ inputMode, counts }] : [];
    }),
    problems: [...categories.values()].sort(
      (a, b) =>
        b.edited + b.rejected - (a.edited + a.rejected) || a.category.localeCompare(b.category),
    ),
    usage,
  };
  if (usage.costUsd.events > 0 && acceptedWithCost > 0) {
    summary.costPerAccepted = costSum / acceptedWithCost;
  }
  return summary;
}
