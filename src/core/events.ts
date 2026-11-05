import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTargetName } from './target-name.ts';

export const AGENTS = ['planner', 'generator', 'healer', 'other'] as const;
export const INPUT_MODES = ['explore', 'requirements', 'manual-cases', 'hybrid'] as const;
export const OUTCOMES = ['accepted', 'edited', 'rejected'] as const;

export type Agent = (typeof AGENTS)[number];
export type InputMode = (typeof INPUT_MODES)[number];
export type Outcome = (typeof OUTCOMES)[number];

export interface AgentEvent {
  date: string;
  agent: Agent;
  task: string;
  inputMode: InputMode;
  outcome: Outcome;
  category: string;
  requirement?: string;
  test?: string;
  session?: string;
  evidence?: string;
  note?: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
  durationSeconds?: number;
  iterations?: number;
  reviewMinutes?: number;
}

const STRING_FIELDS = {
  task: 200,
  requirement: 100,
  test: 200,
  session: 100,
  evidence: 300,
  note: 500,
} as const;
const NUMBER_FIELDS = [
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'costUsd',
  'durationSeconds',
  'iterations',
  'reviewMinutes',
] as const;
const CATEGORY_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KNOWN_KEYS = new Set<string>([
  'date',
  'agent',
  'inputMode',
  'outcome',
  'category',
  ...Object.keys(STRING_FIELDS),
  ...NUMBER_FIELDS,
]);
const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function oneOf<T extends string>(value: unknown, allowed: readonly T[], key: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new Error(`${key} must be one of: ${allowed.join(', ')}.`);
  }
  return value as T;
}

function text(value: unknown, key: string, max: number): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${key} must be a non-empty string.`);
  }
  if (value.length > max) {
    throw new Error(`${key} must be at most ${max} characters.`);
  }
  if (/[\r\n]/.test(value)) {
    throw new Error(`${key} must be a single line.`);
  }
  return value;
}

/**
 * Checks one event record. Records hold links and categories, not prompts or page
 * content, so every text field is a short single line.
 */
export function validateEvent(raw: unknown): AgentEvent {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('An event must be an object.');
  }
  const input = raw as Record<string, unknown>;

  for (const key of Object.keys(input)) {
    if (!KNOWN_KEYS.has(key)) {
      throw new Error(`Unknown event field "${key}".`);
    }
  }

  const date = text(input['date'], 'date', 40);
  if (Number.isNaN(Date.parse(date))) {
    throw new Error('date must be an ISO date or timestamp.');
  }
  const category = text(input['category'], 'category', 40);
  if (!CATEGORY_PATTERN.test(category)) {
    throw new Error('category must be lowercase words joined by hyphens, such as weak-assertion.');
  }

  const event: AgentEvent = {
    date,
    agent: oneOf(input['agent'], AGENTS, 'agent'),
    task: text(input['task'], 'task', STRING_FIELDS.task),
    inputMode: oneOf(input['inputMode'], INPUT_MODES, 'inputMode'),
    outcome: oneOf(input['outcome'], OUTCOMES, 'outcome'),
    category,
  };

  for (const key of ['requirement', 'test', 'session', 'evidence', 'note'] as const) {
    if (input[key] !== undefined) {
      event[key] = text(input[key], key, STRING_FIELDS[key]);
    }
  }
  for (const key of NUMBER_FIELDS) {
    const value = input[key];
    if (value !== undefined) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(`${key} must be a number that is zero or more.`);
      }
      event[key] = value;
    }
  }
  return event;
}

export function eventLogPath(target: string, root: string = defaultRoot): string {
  validateTargetName(target);
  return path.join(root, 'targets', target, 'logs', 'events.jsonl');
}

/** Validates an event and appends it as one line to the target's event log. */
export function appendEvent(target: string, raw: unknown, root: string = defaultRoot): string {
  const event = validateEvent(raw);
  const file = eventLogPath(target, root);
  if (!existsSync(path.join(root, 'targets', target))) {
    throw new Error(`Target "${target}" does not exist. Create it with npm run kit:new-target.`);
  }
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(event)}\n`, 'utf8');
  return file;
}
