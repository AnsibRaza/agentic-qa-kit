# Inputs

Put the material the Planner works from here: requirements or user stories, a list of manual test cases, or an exploration charter. Leave it empty to start from the system itself.

## Requirements

1. Copy `requirements.example.md` to `requirements.md` and write your own. The format is described in a comment in that file.
2. Run `npm run inputs:import -- <target>`.

The command writes `requirements.json`. It writes nothing, and removes an earlier `requirements.json`, when the file has a problem (exit code 1) or an open question has no answer (exit code 2). Do not edit `requirements.json` by hand.

Do not commit real client material.
