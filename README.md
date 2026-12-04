# agentic-qa-kit

[![CI](https://github.com/AnsibRaza/agentic-qa-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/AnsibRaza/agentic-qa-kit/actions/workflows/ci.yml)

An AI-assisted QA kit that covers the QA process from requirements and test design to automation, review and reporting, with a human review gate at every step. Playwright is the first supported automation tool. Clone it, configure it for your own system, and run it.

Status: work in progress. Setup instructions will land here as the kit is built.

## Requirements

- Node.js 20 or newer
- npm

## Set up

```bash
npm install
npm run kit:init
```

`kit:init` checks your setup and changes nothing. It downloads nothing either: where something is missing, it prints the command to run. Each line starts with a tag:

- `[ok]` the check passed.
- `[warn]` something is missing or wrong, and the line under it says what to run. The run still succeeds.
- `[fail]` Node is too old or the dependencies are not installed. The command exits with code 1.
- `[info]` a note, for example that you have no target yet.

It checks the Node version, the installed dependencies, the browsers your targets ask for, the git hooks, the three agent definitions, and that each target in `targets/` has a config that loads. Run it again after you fix something.

## Running against a target

A target is one system under test. Create one from the template, then run it:

```bash
npm run kit:new-target -- <name>
```

The name uses lowercase letters, digits and hyphens. The command creates `targets/<name>/target.config.json`:

```json
{
  "tool": "playwright",
  "baseURL": "https://your-system.example",
  "allowedHosts": ["your-system.example"],
  "browsers": ["chromium"]
}
```

- `baseURL` is the system under test. The `BASE_URL` environment variable overrides it.
- `allowedHosts` lists the hosts the agents may visit. If you leave it out, only the `baseURL` host is allowed.
- `browsers` lists the browsers the tests run on: `chromium`, `firefox` and `webkit`. If you leave it out, tests run on Chromium only.
- `tool` is the automation tool. `playwright` is the only one for now.

Misspelled settings and invalid values are rejected with the file path in the message. Edit the file, then run:

```bash
TARGET=<name> npm test
```

On Windows PowerShell, set the variable first: `$env:TARGET="<name>"; npm test`.

Each listed browser must be installed once, for example `npx playwright install firefox webkit` (a download); `kit:init` tells you which are missing. Add `-- --project=firefox` to run one of the listed browsers.

Your target files stay out of git. See `targets/_template/README.md`.

## Planning from requirements

Write what the system should do, and let the Planner plan tests from that instead of only from what it sees.

1. In `targets/<name>/inputs/`, copy `requirements.example.md` to `requirements.md` and write your requirements. The format is described in the file.
2. Start Claude Code with `TARGET` set to the target, then type `/plan-requirements <name>`.

The command imports the requirements and stops if a question is unanswered. It then looks for vague or missing points that would change what a test expects, adds them as new open questions and stops. It does not answer them: you do, then you run it again. With no questions left it asks the Planner for a plan in `targets/<name>/specs/`.

The plan starts with a short block that links it back to the requirements:

```yaml
---
mode: requirements
source: [REQ-001, REQ-002]
openQuestions: []
coverage:
  AC-001.1: ['1.1']
  AC-002.1: []
---
```

`coverage` lists every acceptance criterion with the plan scenarios that cover it; an empty list means not covered. An assistant writes this block, and nothing checks it automatically yet, so review it with the plan.

## Fixtures and the allowed-hosts guard

Tests import `test` and `expect` from `src/core/fixtures.ts` instead of `@playwright/test`. The shared `test` adds:

- `targetConfig`, the validated config of the current target.
- A guard that aborts any request to a host that is not in `allowedHosts`, so an agent exploring or repairing tests cannot wander off the system under test. If a page needs a third-party host, such as a font or payment provider, add it to `allowedHosts`. An empty `allowedHosts` turns the guard off.

The matching logic and the route handler are unit tested without a browser. `npm run test:smoke` also runs the guard in a real Chromium, and `npm run test:smoke:all` in Chromium, Firefox and WebKit, as CI does. Both run against a synthetic local app in `kit/fixtures/`: an invented "Example Shop" on one host, and a second host the target may not visit. The second host counts the requests it receives, so the tests check that blocked requests never arrived, not only that the page reports them as blocked. A control test runs the same page without the guard and shows the request does get through. The first run needs a browser: `npx playwright install chromium`, plus `firefox webkit` for all three.

The guard covers requests made by the browser context. It does not cover Playwright's `request` fixture, or other tools an assistant may have, such as a shell or a separate fetch tool. Treat it as one layer, not a sandbox.

## Agent event log

Record how each agent run went, so you can see what works and what to fix:

```bash
npm run agent:log -- <name> --agent generator --task "Checkout tests from plan"   --input-mode requirements --outcome edited --category weak-assertion
```

Each call appends one validated line to `targets/<name>/logs/events.jsonl`. An event has the agent (`planner`, `generator`, `healer` or `other`), the task, the input mode (`explore`, `requirements`, `manual-cases` or `hybrid`), the outcome (`accepted`, `edited` or `rejected`) and a short category. Optional fields are `--requirement`, `--test`, `--session`, `--evidence`, `--note` and usage numbers such as `--input-tokens`, `--cost-usd` and `--review-minutes`.

Records hold links and categories, not prompts or page content: every text field is a short single line, and a record with an unknown field or a bad value is rejected and writes nothing. The `logs` folder is ignored by git.

## Agent scorecard

Turn the log into a short report:

```bash
npm run agent:report -- <name>
```

This writes `targets/<name>/reports/AGENT-SCORECARD.md` and replaces it on each run. It shows outcomes by agent and by input mode, the most common categories among edited and rejected results, and usage totals. Every rate shows how many events it is based on, and a note warns when there are fewer than ten. Totals add up only the numbers you logged: an event without a cost adds nothing, and the table says how many events reported each number. A log line that is not a valid event is skipped and listed at the end of the report. The `reports` folder is ignored by git.

## Agents

The kit uses Playwright's Planner, Generator and Healer agents through Claude Code:

- **Planner** explores a system and saves a Markdown test plan in `targets/<name>/specs/`.
- **Generator** turns a plan into Playwright tests.
- **Healer** runs failing tests, finds the cause and proposes a fix.

A person reviews every plan, test and fix before it merges. The rules the agents follow are in `CLAUDE.md`.

Set `TARGET` before starting Claude Code in this folder, so the agents use the same target as your tests. Claude Code asks you to approve the `playwright-test` server in `.mcp.json` the first time. The agent definitions in `.claude/agents/` are generated by `npx playwright init-agents --loop=claude`. Regenerate them after upgrading Playwright. Regenerating also overwrites `.mcp.json`; restore it afterwards with `git checkout .mcp.json`.

## Development scripts

| Script                   | What it does                                 |
| ------------------------ | -------------------------------------------- |
| `npm run lint`           | Lint the code with ESLint                    |
| `npm run typecheck`      | Type-check with strict TypeScript, no output |
| `npm run format`         | Format all files with Prettier               |
| `npm run format:check`   | Check formatting without changing files      |
| `npm run test:kit`       | Run the unit tests for the kit scripts       |
| `npm run test:smoke`     | Run the guard in Chromium (fixture app)      |
| `npm run test:smoke:all` | Run the guard in all three browsers          |
| `npm run agent:log`      | Append an agent event to a target's log      |
| `npm run agent:report`   | Write a target's agent scorecard             |
| `npm run inputs:import`  | Turn a target's requirements into JSON       |

Install dependencies first with `npm install`.

## Git hooks

`npm install` sets up three hooks with Husky:

- `commit-msg` checks the message follows Conventional Commits, such as `feat: add login page object`.
- `pre-commit` runs ESLint and Prettier on the files you are committing.
- `pre-push` refuses a direct push to `main`. Push a branch and open a pull request instead.
