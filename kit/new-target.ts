import { copyFileSync, cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const MAX_NAME_LENGTH = 40;
const GENERATED_FOLDERS = new Set(['playwright-report', 'test-results']);

export function validateTargetName(name: string): void {
  if (name.length === 0 || name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) {
    throw new Error(
      `Invalid target name "${name}". Use 1 to ${MAX_NAME_LENGTH} lowercase letters, digits or ` +
        'hyphens, starting with a letter or digit.',
    );
  }
}

export function createTarget(name: string, root: string): string {
  validateTargetName(name);

  const template = path.join(root, 'targets', '_template');
  const target = path.join(root, 'targets', name);

  if (!existsSync(template)) {
    throw new Error(`Template not found at ${template}.`);
  }
  if (existsSync(target)) {
    throw new Error(`Target "${name}" already exists at ${target}.`);
  }

  cpSync(template, target, {
    recursive: true,
    errorOnExist: true,
    filter: (source) => !GENERATED_FOLDERS.has(path.basename(source)),
  });

  const example = path.join(target, 'target.config.example.json');
  if (existsSync(example)) {
    copyFileSync(example, path.join(target, 'target.config.json'));
  }
  return target;
}

function main(): void {
  const name = process.argv[2];
  if (!name) {
    console.error('Usage: npm run kit:new-target -- <name>');
    process.exit(1);
  }

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const target = createTarget(name, root);
    console.log(`Created ${path.relative(root, target)}`);
    console.log(
      `Next: edit ${path.join(path.relative(root, target), 'target.config.json')}, then run: TARGET=${name} npm test`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
