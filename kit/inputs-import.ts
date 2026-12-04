import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRequirements, unansweredQuestions } from '../src/core/requirements.ts';
import type { OpenQuestion, Requirement } from '../src/core/requirements.ts';
import { validateTargetName } from '../src/core/target-name.ts';

export interface ImportResult {
  requirements: Requirement[];
  /** Open questions nobody has answered. While there are any, nothing is written. */
  unanswered: OpenQuestion[];
  output: string;
}

/**
 * Turns `targets/<name>/inputs/requirements.md` into `requirements.json` beside it. A failed or
 * blocked import removes an earlier `requirements.json`, so planning cannot use an out-of-date one.
 */
export function importRequirements(name: string, root: string): ImportResult {
  validateTargetName(name);

  const target = path.join(root, 'targets', name);
  if (!existsSync(target)) {
    throw new Error(`Target "${name}" does not exist. Create it with npm run kit:new-target.`);
  }
  const source = path.join(target, 'inputs', 'requirements.md');
  const output = path.join(target, 'inputs', 'requirements.json');
  rmSync(output, { force: true });
  if (!existsSync(source)) {
    throw new Error(`No ${source}. Start from requirements.example.md in the same folder.`);
  }

  const requirements = parseRequirements(readFileSync(source, 'utf8'));
  const unanswered = unansweredQuestions(requirements);
  if (unanswered.length === 0) {
    const document = { version: 1, source: 'requirements.md', requirements };
    writeFileSync(output, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  }
  return { requirements, unanswered, output };
}

/** Exit codes: 0 imported, 1 the file cannot be read, 2 open questions still need answers. */
export function run(args: string[], root: string, log: (line: string) => void): number {
  const [name, ...extra] = args;
  if (!name || extra.length > 0) {
    log('Usage: npm run inputs:import -- <target>');
    return 1;
  }

  try {
    const { requirements, unanswered, output } = importRequirements(name, root);
    if (unanswered.length > 0) {
      log(`Answer these open questions in requirements.md before planning:`);
      for (const question of unanswered) log(`- ${question.id}: ${question.text}`);
      return 2;
    }
    const criteria = requirements.reduce((sum, r) => sum + r.acceptanceCriteria.length, 0);
    log(`Imported ${requirements.length} requirement(s), ${criteria} acceptance criteria.`);
    log(`Wrote ${path.relative(root, output)}`);
    return 0;
  } catch (error) {
    log(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  process.exitCode = run(process.argv.slice(2), root, (line) => console.log(line));
}
