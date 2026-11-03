# agentic-qa-kit

[![CI](https://github.com/AnsibRaza/agentic-qa-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/AnsibRaza/agentic-qa-kit/actions/workflows/ci.yml)

An AI-assisted QA kit that covers the QA process from requirements and test design to automation, review and reporting, with a human review gate at every step. Playwright is the first supported automation tool. Clone it, configure it for your own system, and run it.

Status: work in progress. Setup instructions will land here as the kit is built.

## Requirements

- Node.js 20 or newer
- npm

## Running against a target

A target is one system under test. Copy `targets/_template/` to `targets/<name>/`, then run:

```bash
TARGET=<name> BASE_URL=https://your-system.example npm test
```

On Windows PowerShell, set the variables first: `$env:TARGET="<name>"; $env:BASE_URL="https://your-system.example"; npm test`.

Your target files stay out of git. See `targets/_template/README.md`.

## Development scripts

| Script                 | What it does                                 |
| ---------------------- | -------------------------------------------- |
| `npm run lint`         | Lint the code with ESLint                    |
| `npm run typecheck`    | Type-check with strict TypeScript, no output |
| `npm run format`       | Format all files with Prettier               |
| `npm run format:check` | Check formatting without changing files      |

Install dependencies first with `npm install`.
