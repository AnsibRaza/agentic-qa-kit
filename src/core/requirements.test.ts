import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRequirements, RequirementsError, unansweredQuestions } from './requirements.ts';

const VALID = `# Example Shop requirements

Text above the first requirement is ignored.

## REQ-001: Search the catalogue
As a shopper, I want to search by name,
so that I can find an item quickly.

### Acceptance criteria
- AC-001.1: Searching a name shows matching products.
- AC-001.2: A search with no match
  shows a "no results" message.

### Open questions
- Q-001.1: Is the search case sensitive?
  - Answer: No.

## REQ-002: Sort the catalogue

### Acceptance criteria
- AC-002.1: Products can be sorted by price.
`;

function problemsOf(markdown: string): string[] {
  try {
    parseRequirements(markdown);
  } catch (error) {
    assert.ok(error instanceof RequirementsError);
    return error.problems;
  }
  assert.fail('expected the file to be rejected');
}

function oneRequirement(body: string): string {
  return `## REQ-001: Title\n### Acceptance criteria\n- AC-001.1: Works.\n${body}`;
}

describe('parseRequirements', () => {
  it('reads requirements, criteria, questions and wrapped lines', () => {
    assert.deepEqual(parseRequirements(VALID), [
      {
        id: 'REQ-001',
        title: 'Search the catalogue',
        description: 'As a shopper, I want to search by name, so that I can find an item quickly.',
        acceptanceCriteria: [
          { id: 'AC-001.1', text: 'Searching a name shows matching products.' },
          { id: 'AC-001.2', text: 'A search with no match shows a "no results" message.' },
        ],
        openQuestions: [{ id: 'Q-001.1', text: 'Is the search case sensitive?', answer: 'No.' }],
      },
      {
        id: 'REQ-002',
        title: 'Sort the catalogue',
        description: '',
        acceptanceCriteria: [{ id: 'AC-002.1', text: 'Products can be sorted by price.' }],
        openQuestions: [],
      },
    ]);
  });

  it('reads files with Windows line endings and a byte order mark', () => {
    const windows = `\uFEFF${VALID.replace(/\n/g, '\r\n')}`;
    assert.deepEqual(parseRequirements(windows), parseRequirements(VALID));
  });

  it('ignores HTML comments, including a commented-out requirement', () => {
    const commented = `${VALID}\n<!--\n## REQ-009: Not yet\n-->\n`;
    assert.equal(parseRequirements(commented).length, 2);
  });

  it('rejects a file with no requirements', () => {
    assert.match(problemsOf('# Nothing here\n').join(), /no requirements found/);
  });

  it('rejects a requirement without acceptance criteria', () => {
    assert.deepEqual(problemsOf('## REQ-001: Title\nSome text.\n'), [
      'REQ-001 has no acceptance criteria.',
    ]);
  });

  it('rejects a heading that is not a requirement id', () => {
    assert.match(problemsOf('## Search\n').join(), /line 1: a requirement heading/);
  });

  it('rejects a repeated requirement id', () => {
    const twice = `${oneRequirement('')}${oneRequirement('')}`;
    assert.match(problemsOf(twice).join('\n'), /REQ-001 is used more than once/);
  });

  it('rejects a repeated criterion id', () => {
    const problems = problemsOf(oneRequirement('- AC-001.1: Again.\n'));
    assert.deepEqual(problems, ['line 4: AC-001.1 is used more than once.']);
  });

  it('rejects an id that belongs to another requirement', () => {
    const problems = problemsOf(oneRequirement('- AC-002.1: Wrong place.\n'));
    assert.match(problems.join(), /expected an id like AC-001\.1 under REQ-001, found AC-002\.1/);
  });

  it('rejects a criterion listed under open questions', () => {
    const problems = problemsOf(oneRequirement('### Open questions\n- AC-001.2: Misplaced.\n'));
    assert.match(problems.join(), /expected an id like Q-001\.1/);
  });

  it('rejects an item without an id instead of dropping it', () => {
    const problems = problemsOf(oneRequirement('- Also does this.\n'));
    assert.deepEqual(problems, ['line 4: not understood: "- Also does this.".']);
  });

  it('rejects an unknown sub-heading and empty text', () => {
    assert.match(problemsOf(oneRequirement('### Notes\n')).join(), /only sub-headings/);
    assert.match(problemsOf(oneRequirement('- AC-001.2:\n')).join(), /AC-001\.2 has no text/);
  });

  it('reports every problem at once', () => {
    assert.equal(problemsOf('## REQ-001: A\n## REQ-002: B\n').length, 2);
  });
});

describe('unansweredQuestions', () => {
  it('returns questions with an empty or missing answer', () => {
    const requirements = parseRequirements(
      oneRequirement(
        '### Open questions\n- Q-001.1: Empty?\n  - Answer:\n- Q-001.2: Missing?\n' +
          '- Q-001.3: Done?\n  - Answer: Yes,\n    on Mondays.\n',
      ),
    );
    assert.deepEqual(
      unansweredQuestions(requirements).map((q) => q.id),
      ['Q-001.1', 'Q-001.2'],
    );
    assert.equal(requirements[0]?.openQuestions[2]?.answer, 'Yes, on Mondays.');
  });
});
