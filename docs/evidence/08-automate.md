# 08 — Automate

## Current status
Implemented locally: `.github/workflows/ci.yml` runs for pull requests and pushes to any branch, including the competition branch.

## Planned automation
- GitHub Actions on pull requests: install root and controlled fixture dependencies from their lockfiles, run root tests, typecheck, build, and the controlled fixture test. Fixture install scripts are disabled.
- A scheduled workflow may run the read-only fixture scan and publish no secrets or target-repository content.
- Keep manual approval for upgrade trials and merge decisions.

## Evidence to capture
Workflow file and exact permissions are recorded. The workflow grants `contents: read` only. First hosted run exposed a missing fixture dependency install; after adding a scripts-disabled fixture install, the hosted rerun passed all steps (18 tests). A follow-up uses Node 24-compatible checkout/setup actions and passed in 34 seconds with no annotations. [Hosted run](https://github.com/prakharmsd/Kavach-PR/actions/runs/47363247907). No scheduled job is implemented.
