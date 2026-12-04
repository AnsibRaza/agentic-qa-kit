# Target template

A target is one system under test. Copy this folder to `targets/<name>/` and work from there.

```
targets/<name>/
  target.config.json   base URL, allowed hosts, browsers and tool (made from the example by kit:new-target)
  tests/    Playwright tests, including seed.spec.ts
  specs/    test plans written by the Planner
  inputs/   requirements, manual test cases or a charter
  pages/    page objects
```

Run a target:

```bash
TARGET=<name> npm test
```

Files under `targets/<name>/` are ignored by git except this template, so your tests and results stay out of the kit.
