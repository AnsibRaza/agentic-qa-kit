export interface AcceptanceCriterion {
  id: string;
  text: string;
}

export interface OpenQuestion {
  id: string;
  text: string;
  /** `null` until a person has answered it. */
  answer: string | null;
}

export interface Requirement {
  id: string;
  title: string;
  description: string;
  acceptanceCriteria: AcceptanceCriterion[];
  openQuestions: OpenQuestion[];
}

/** Every problem found in a requirements file, so they can all be fixed in one pass. */
export class RequirementsError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`The requirements file has problems:\n${problems.map((p) => `- ${p}`).join('\n')}`);
    this.name = 'RequirementsError';
    this.problems = problems;
  }
}

type Section = 'description' | 'criteria' | 'questions';

const REQUIREMENT_HEADING = /^##\s+REQ-(\d{3})\s*:\s*(.*)$/;
const ITEM = /^-\s+([A-Z]+-\d+(?:\.\d+)?)\s*:\s*(.*)$/;
const ANSWER = /^\s+-\s+Answer\s*:\s*(.*)$/i;
const CONTINUATION = /^\s+(\S.*)$/;

/** Blanks out HTML comments but keeps their line breaks, so line numbers stay right. */
function stripComments(markdown: string): string {
  return markdown.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ''));
}

function join(first: string, next: string): string {
  return first === '' ? next : `${first} ${next}`;
}

/**
 * Reads requirements written in the kit's Markdown format. Ids are written by the author, so they
 * stay the same when text moves. Anything the parser does not understand is reported, never
 * silently dropped.
 */
export function parseRequirements(markdown: string): Requirement[] {
  const lines = stripComments(markdown.replace(/^\uFEFF/, '')).split(/\r?\n/);
  const requirements: Requirement[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();

  let current: Requirement | undefined;
  let number = '';
  let section: Section = 'description';
  let criterion: AcceptanceCriterion | undefined;
  let question: OpenQuestion | undefined;
  let answering = false;

  const startSection = (next: Section): void => {
    section = next;
    criterion = undefined;
    question = undefined;
    answering = false;
  };

  lines.forEach((raw, index) => {
    const line = raw.trimEnd();
    const report = (message: string): void => {
      problems.push(`line ${index + 1}: ${message}`);
    };

    if (/^##(?!#)/.test(line)) {
      startSection('description');
      const heading = REQUIREMENT_HEADING.exec(line);
      if (!heading) {
        report('a requirement heading must look like "## REQ-001: Title".');
        current = undefined;
        return;
      }
      number = heading[1] as string;
      const id = `REQ-${number}`;
      const title = (heading[2] as string).trim();
      if (title === '') report(`${id} has no title.`);
      if (seen.has(id)) report(`${id} is used more than once.`);
      seen.add(id);
      current = { id, title, description: '', acceptanceCriteria: [], openQuestions: [] };
      requirements.push(current);
      return;
    }
    // Text above the first requirement is an introduction and is ignored.
    if (!current || line === '') return;

    if (line.startsWith('###')) {
      const name = line.replace(/^#+\s*/, '').toLowerCase();
      if (name === 'acceptance criteria') startSection('criteria');
      else if (name === 'open questions') startSection('questions');
      else report('the only sub-headings are "Acceptance criteria" and "Open questions".');
      return;
    }

    if (section === 'description') {
      current.description = join(current.description, line.trim());
      return;
    }

    const item = ITEM.exec(line);
    if (item) {
      const id = item[1] as string;
      const text = (item[2] as string).trim();
      const prefix = section === 'criteria' ? 'AC' : 'Q';
      if (!new RegExp(`^${prefix}-${number}\\.\\d+$`).test(id)) {
        report(`expected an id like ${prefix}-${number}.1 under ${current.id}, found ${id}.`);
      }
      if (seen.has(id)) report(`${id} is used more than once.`);
      seen.add(id);
      if (text === '') report(`${id} has no text.`);
      answering = false;
      if (section === 'criteria') {
        criterion = { id, text };
        current.acceptanceCriteria.push(criterion);
      } else {
        question = { id, text, answer: null };
        current.openQuestions.push(question);
      }
      return;
    }

    const answer = section === 'questions' && question ? ANSWER.exec(line) : null;
    if (answer && question) {
      question.answer = (answer[1] as string).trim() || null;
      answering = true;
      return;
    }

    const more = CONTINUATION.exec(line)?.[1];
    if (more && section === 'criteria' && criterion) {
      criterion.text = join(criterion.text, more);
      return;
    }
    if (more && section === 'questions' && question) {
      if (answering) question.answer = join(question.answer ?? '', more);
      else question.text = join(question.text, more);
      return;
    }
    report(`not understood: "${line.trim()}".`);
  });

  if (requirements.length === 0) {
    problems.push('no requirements found. Start one with "## REQ-001: Title".');
  }
  for (const requirement of requirements) {
    if (requirement.acceptanceCriteria.length === 0) {
      problems.push(`${requirement.id} has no acceptance criteria.`);
    }
  }
  if (problems.length > 0) throw new RequirementsError(problems);
  return requirements;
}

export function unansweredQuestions(requirements: Requirement[]): OpenQuestion[] {
  return requirements.flatMap((r) => r.openQuestions.filter((q) => q.answer === null));
}
