# 08 — Automate

## Current status
Implemented locally: `.github/workflows/ci.yml` runs for pull requests and pushes to any branch, including the competition branch.

## Planned automation
- GitHub Actions on pull requests: install from the lockfile, run root tests, typecheck, build, and the controlled fixture test.
- A scheduled workflow may run the read-only fixture scan and publish no secrets or target-repository content.
- Keep manual approval for upgrade trials and merge decisions.

## Evidence to capture
Workflow file and exact permissions are recorded. The workflow grants `contents: read` only. A successful hosted CI run is pending publication, and no scheduled job is implemented.
