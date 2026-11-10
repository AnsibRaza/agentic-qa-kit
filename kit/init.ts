import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTargetConfig } from '../src/core/target-config.ts';

export type Status = 'ok' | 'warn' | 'fail' | 'info';

export interface CheckResult {
  status: Status;
  message: string;
  /** What to run or change. Shown under a warning or a failure. */
  fix?: string;
}

/** Facts about the machine that the checks cannot read from the kit folder itself. */
export interface Environment {
  nodeVersion: string;
  /** Where Playwright expects Chromium, or undefined when Playwright could not tell. */
  browserPath: string | undefined;
  /** The `core.hooksPath` git setting. `null` when the folder is not a git repository. */
  hooksPath: string | undefined | null;
}

const DEFAULT_NODE_MAJOR = 20;
const EXPECTED_HOOKS_PATH = '.husky/_';
const PLACEHOLDER_HOST = 'your-system.example';
const AGENT_FILES = [
  'playwright-test-planner.md',
  'playwright-test-generator.md',
  'playwright-test-healer.md',
];

function requiredNodeMajor(root: string): number {
  try {
    const parsed = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      engines?: { node?: string };
    };
    const match = /\d+/.exec(parsed.engines?.node ?? '');
    return match ? Number(match[0]) : DEFAULT_NODE_MAJOR;
  } catch {
    return DEFAULT_NODE_MAJOR;
  }
}

function checkNode(root: string, nodeVersion: string): CheckResult {
  const required = requiredNodeMajor(root);
  const major = Number(nodeVersion.split('.')[0]);
  if (major >= required) {
    return { status: 'ok', message: `Node ${nodeVersion}` };
  }
  return {
    status: 'fail',
    message: `Node ${nodeVersion} is too old. The kit needs Node ${required} or newer.`,
    fix: `Install Node ${required} or newer, then run this again.`,
  };
}

function checkDependencies(root: string): CheckResult {
  if (existsSync(path.join(root, 'node_modules', '@playwright', 'test', 'package.json'))) {
    return { status: 'ok', message: 'Dependencies are installed' };
  }
  return {
    status: 'fail',
    message: 'Dependencies are not installed.',
    fix: 'npm install',
  };
}

function checkBrowser(browserPath: string | undefined): CheckResult {
  if (browserPath && existsSync(browserPath)) {
    return { status: 'ok', message: 'Chromium is installed' };
  }
  return {
    status: 'warn',
    message: 'Chromium is not installed, so tests cannot run yet.',
    fix: 'npx playwright install chromium (a download of about 150 MB)',
  };
}

function checkHooks(hooksPath: string | undefined | null): CheckResult {
  if (hooksPath === null) {
    return { status: 'info', message: 'Not a git repository, so the git hooks are not checked' };
  }
  if (hooksPath === EXPECTED_HOOKS_PATH) {
    return { status: 'ok', message: 'Git hooks are active' };
  }
  return {
    status: 'warn',
    message:
      'Git hooks are not active, so commit checks and the guard against pushing to main are off.',
    fix: 'npm run prepare',
  };
}

function checkAgents(root: string): CheckResult {
  const missing = AGENT_FILES.filter(
    (file) => !existsSync(path.join(root, '.claude', 'agents', file)),
  );
  if (missing.length === 0) {
    return { status: 'ok', message: 'Planner, Generator and Healer definitions are present' };
  }
  return {
    status: 'warn',
    message: `Missing agent definitions: ${missing.join(', ')}.`,
    fix: 'npx playwright init-agents --loop=claude (it also overwrites .mcp.json; restore it with git checkout .mcp.json)',
  };
}

function targetNames(root: string): string[] {
  const folder = path.join(root, 'targets');
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.'),
    )
    .map((entry) => entry.name)
    .sort();
}

function checkTarget(root: string, name: string): CheckResult {
  const file = path.join('targets', name, 'target.config.json');
  if (!existsSync(path.join(root, file))) {
    return {
      status: 'warn',
      message: `Target "${name}" has no ${file}.`,
      fix: `Copy targets/${name}/target.config.example.json to ${file} and edit it.`,
    };
  }
  try {
    // An empty environment, so a BASE_URL set in the shell does not hide the file's own value.
    const config = loadTargetConfig(name, { root, env: {} });
    if (config.baseURL && new URL(config.baseURL).host === PLACEHOLDER_HOST) {
      return {
        status: 'warn',
        message: `Target "${name}" still has the placeholder base URL.`,
        fix: `Set baseURL and allowedHosts in ${file}.`,
      };
    }
    return { status: 'ok', message: `Target "${name}" config loads` };
  } catch (error) {
    return {
      status: 'warn',
      message: `Target "${name}" has a config problem: ${error instanceof Error ? error.message : String(error)}`,
      fix: `Edit ${file}.`,
    };
  }
}

/** Runs every check and returns the results in the order they are shown. Reads, never writes. */
export function runChecks(root: string, environment: Environment): CheckResult[] {
  const results = [checkNode(root, environment.nodeVersion), checkDependencies(root)];
  if (results[1]?.status === 'ok') {
    results.push(checkBrowser(environment.browserPath));
  }
  results.push(checkHooks(environment.hooksPath), checkAgents(root));

  const names = targetNames(root);
  if (names.length === 0) {
    results.push({
      status: 'info',
      message: 'No target yet.',
      fix: 'npm run kit:new-target -- <name>',
    });
  } else {
    results.push(...names.map((name) => checkTarget(root, name)));
  }
  return results;
}

const TAGS: Record<Status, string> = {
  ok: '[ok]  ',
  warn: '[warn]',
  fail: '[fail]',
  info: '[info]',
};

/** Turns results into the lines to print. */
export function formatResults(results: readonly CheckResult[]): string[] {
  return results.flatMap(({ status, message, fix }) => [
    `${TAGS[status]} ${message}`,
    ...(fix ? [`       ${status === 'info' ? 'Next' : 'Fix'}: ${fix}`] : []),
  ]);
}

/** 1 when a required check failed, otherwise 0. Warnings do not fail the run. */
export function exitCode(results: readonly CheckResult[]): number {
  return results.some((result) => result.status === 'fail') ? 1 : 0;
}

function readHooksPath(root: string): string | undefined | null {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    // A kit folder that sits inside some other repository is not a repository of its own.
    if (path.relative(path.resolve(top), path.resolve(root)) !== '') {
      return null;
    }
  } catch {
    return null;
  }
  try {
    const value = execFileSync('git', ['config', 'core.hooksPath'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return value === '' ? undefined : value;
  } catch {
    // git exits with 1 when the setting is not set.
    return undefined;
  }
}

async function readBrowserPath(): Promise<string | undefined> {
  try {
    const { chromium } = await import('@playwright/test');
    return chromium.executablePath();
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const results = runChecks(root, {
    nodeVersion: process.versions.node,
    browserPath: await readBrowserPath(),
    hooksPath: readHooksPath(root),
  });
  console.log(formatResults(results).join('\n'));
  process.exitCode = exitCode(results);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
