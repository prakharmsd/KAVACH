# 08 — Automate

## Current status
Implemented locally: `.github/workflows/ci.yml` runs for pull requests and pushes to any branch, including the competition branch.

## Planned automation
- GitHub Actions on pull requests: install root and controlled fixture dependencies from their lockfiles, run root tests, typecheck, build, and the controlled fixture test. Fixture install scripts are disabled.
- A scheduled workflow may run the read-only fixture scan and publish no secrets or target-repository content.
- Keep manual approval for upgrade trials and merge decisions.

## Evidence to capture
Workflow file and exact permissions are recorded. The workflow grants `contents: read` only. The latest hosted run [47370138069](https://github.com/prakharmsd/Kavach-PR/actions/runs/47370138069) passed with 27 tests, typecheck, production build, and fixture validation. No scheduled job is implemented.
