import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTargetConfig, SUPPORTED_BROWSERS } from '../src/core/target-config.ts';
import type { BrowserName } from '../src/core/target-config.ts';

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
  /** Where Playwright expects each browser. A browser is missing when Playwright could not tell. */
  browserPaths: Partial<Record<BrowserName, string>>;
  /** The `core.hooksPath` git setting. `null` when the folder is not a git repository. */
  hooksPath: string | undefined | null;
}

const DEFAULT_NODE_MAJOR = 20;
const EXPECTED_HOOKS_PATH = '.husky/_';
const PLACEHOLDER_HOST = 'your-system.example';
const BROWSER_LABELS: Record<BrowserName, string> = {
  chromium: 'Chromium',
  firefox: 'Firefox',
  webkit: 'WebKit',
};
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

function checkBrowser(name: BrowserName, browserPath: string | undefined): CheckResult {
  const label = BROWSER_LABELS[name];
  if (browserPath && existsSync(browserPath)) {
    return { status: 'ok', message: `${label} is installed` };
  }
  const size = name === 'chromium' ? 'a download of about 150 MB' : 'a download';
  return {
    status: 'warn',
    message: `${label} is not installed, so tests cannot run on it yet.`,
    fix: `npx playwright install ${name} (${size})`,
  };
}

/** The browsers the targets ask for. Chromium when no target config says anything. */
function neededBrowsers(root: string, names: readonly string[]): BrowserName[] {
  const needed = new Set<BrowserName>();
  for (const name of names) {
    try {
      for (const browser of loadTargetConfig(name, { root, env: {} }).browsers) needed.add(browser);
    } catch {
      // The target check reports a config that does not load.
    }
  }
  if (needed.size === 0) {
    needed.add('chromium');
  }
  return SUPPORTED_BROWSERS.filter((browser) => needed.has(browser));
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
  const names = targetNames(root);
  if (results[1]?.status === 'ok') {
    results.push(
      ...neededBrowsers(root, names).map((browser) =>
        checkBrowser(browser, environment.browserPaths[browser]),
      ),
    );
  }
  results.push(checkHooks(environment.hooksPath), checkAgents(root));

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

async function readBrowserPaths(): Promise<Environment['browserPaths']> {
  const paths: Environment['browserPaths'] = {};
  try {
    const playwright = await import('@playwright/test');
    for (const name of SUPPORTED_BROWSERS) paths[name] = playwright[name].executablePath();
  } catch {
    // A path Playwright cannot give is reported as a browser that is not installed.
  }
  return paths;
}

async function main(): Promise<void> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const results = runChecks(root, {
    nodeVersion: process.versions.node,
    browserPaths: await readBrowserPaths(),
    hooksPath: readHooksPath(root),
  });
  console.log(formatResults(results).join('\n'));
  process.exitCode = exitCode(results);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
