import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUPPORTED_TOOLS = ['playwright'] as const;
export type Tool = (typeof SUPPORTED_TOOLS)[number];

export const SUPPORTED_BROWSERS = ['chromium', 'firefox', 'webkit'] as const;
export type BrowserName = (typeof SUPPORTED_BROWSERS)[number];

export interface TargetConfig {
  tool: Tool;
  baseURL?: string;
  allowedHosts: string[];
  /** The browsers the tests run on. */
  browsers: BrowserName[];
}

export interface LoadOptions {
  root?: string;
  env?: Record<string, string | undefined>;
}

const KNOWN_KEYS = new Set(['tool', 'baseURL', 'allowedHosts', 'browsers']);
const HOST_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;
const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function readJson(file: string): Record<string, unknown> {
  if (!existsSync(file)) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`${file} is not valid JSON.`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${file} must contain a JSON object.`);
  }
  return parsed as Record<string, unknown>;
}

function parseBaseURL(value: unknown, file: string): string | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`${file}: baseURL must be a string.`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${file}: baseURL "${value}" is not a valid URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${file}: baseURL must start with http:// or https://.`);
  }
  return value;
}

function parseAllowedHosts(value: unknown, file: string): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error(`${file}: allowedHosts must be an array of host names.`);
  }
  return value.map((host) => {
    if (typeof host !== 'string' || !HOST_PATTERN.test(host)) {
      throw new Error(
        `${file}: allowedHosts entry ${JSON.stringify(host)} must be a host name such as ` +
          '"shop.example.com", without a scheme or path.',
      );
    }
    return host.toLowerCase();
  });
}

function parseBrowsers(value: unknown, file: string): BrowserName[] {
  if (value === undefined) {
    return ['chromium'];
  }
  const supported = SUPPORTED_BROWSERS.join(', ');
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${file}: browsers must be a list with at least one of ${supported}.`);
  }
  const names = value.map((name) => {
    if (!SUPPORTED_BROWSERS.includes(name as BrowserName)) {
      throw new Error(
        `${file}: browsers entry ${JSON.stringify(name)} must be one of ${supported}.`,
      );
    }
    return name as BrowserName;
  });
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated) {
    throw new Error(`${file}: browsers lists "${repeated}" more than once.`);
  }
  return names;
}

export function loadTargetConfig(target: string, options: LoadOptions = {}): TargetConfig {
  const root = options.root ?? defaultRoot;
  const env = options.env ?? process.env;
  const file = path.join(root, 'targets', target, 'target.config.json');
  const raw = readJson(file);

  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) {
      throw new Error(`${file}: unknown setting "${key}".`);
    }
  }

  const tool = raw['tool'] ?? 'playwright';
  if (!SUPPORTED_TOOLS.includes(tool as Tool)) {
    throw new Error(`${file}: tool must be one of ${SUPPORTED_TOOLS.join(', ')}.`);
  }

  const baseURL = parseBaseURL(env['BASE_URL'] || raw['baseURL'], file);
  const listedHosts = parseAllowedHosts(raw['allowedHosts'], file);
  const baseHost = baseURL ? new URL(baseURL).host.toLowerCase() : undefined;

  if (listedHosts && baseHost && !listedHosts.includes(baseHost)) {
    throw new Error(`${file}: the base URL host "${baseHost}" is not listed in allowedHosts.`);
  }

  return {
    tool: tool as Tool,
    ...(baseURL ? { baseURL } : {}),
    allowedHosts: listedHosts ?? (baseHost ? [baseHost] : []),
    browsers: parseBrowsers(raw['browsers'], file),
  };
}
