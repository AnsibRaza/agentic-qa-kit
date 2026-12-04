import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { run } from './inputs-import.ts';

const ANSWERED = '## REQ-001: Title\n### Acceptance criteria\n- AC-001.1: Works.\n';
const OPEN = `${ANSWERED}### Open questions\n- Q-001.1: How fast?\n  - Answer:\n`;

describe('inputs:import', () => {
  let root: string;
  let lines: string[];
  let inputs: string;
  let output: string;

  const write = (markdown: string): void =>
    writeFileSync(path.join(inputs, 'requirements.md'), markdown);
  const importShop = (): number => run(['shop'], root, (line) => lines.push(line));

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'kit-inputs-'));
    lines = [];
    inputs = path.join(root, 'targets', 'shop', 'inputs');
    output = path.join(inputs, 'requirements.json');
    mkdirSync(inputs, { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('writes requirements.json and returns 0', () => {
    write(ANSWERED);
    assert.equal(importShop(), 0);
    const document = JSON.parse(readFileSync(output, 'utf8')) as {
      version: number;
      requirements: { id: string }[];
    };
    assert.equal(document.version, 1);
    assert.deepEqual(
      document.requirements.map((r) => r.id),
      ['REQ-001'],
    );
    assert.match(lines.join('\n'), /Imported 1 requirement\(s\), 1 acceptance criteria/);
  });

  it('returns 2, lists the open questions and writes nothing', () => {
    write(OPEN);
    assert.equal(importShop(), 2);
    assert.match(lines.join('\n'), /- Q-001\.1: How fast\?/);
    assert.equal(existsSync(output), false);
  });

  it('removes an earlier requirements.json when a question opens', () => {
    write(ANSWERED);
    importShop();
    write(OPEN);
    importShop();
    assert.equal(existsSync(output), false);
  });

  it('removes an earlier requirements.json when the file becomes invalid', () => {
    write(ANSWERED);
    importShop();
    write('## REQ-001: No criteria\n');
    assert.equal(importShop(), 1);
    assert.equal(existsSync(output), false);
  });

  it('returns 1 when there is no requirements file', () => {
    assert.equal(importShop(), 1);
    assert.match(lines.join('\n'), /requirements\.example\.md/);
  });

  it('returns 1 for a missing target, a bad name or wrong arguments', () => {
    assert.equal(
      run(['other'], root, (line) => lines.push(line)),
      1,
    );
    assert.equal(
      run(['../x'], root, (line) => lines.push(line)),
      1,
    );
    assert.equal(
      run([], root, (line) => lines.push(line)),
      1,
    );
    assert.equal(
      run(['shop', 'extra'], root, (line) => lines.push(line)),
      1,
    );
  });

  it('imports the example shipped in the target template', () => {
    const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const example = path.join(kitRoot, 'targets', '_template', 'inputs', 'requirements.example.md');
    write(readFileSync(example, 'utf8'));
    assert.equal(importShop(), 0, lines.join('\n'));
  });
});
