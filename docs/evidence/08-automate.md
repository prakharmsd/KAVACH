# 08 — Automate

## Current status
Implemented locally: `.github/workflows/ci.yml` runs for pull requests and pushes to any branch, including the competition branch.

## Trial and PR automation
- GitHub Actions on pull requests: install root and controlled fixture dependencies from their lockfiles, run root tests, typecheck, build, and the controlled fixture test. Fixture install scripts are disabled.
- A weekly GitHub run repeats the existing bundled CI suite and fixture trials with `contents: read` permissions.
- The GitLab template provides a manual Docker trial job with an exact reviewed KAVACH commit and maintainer-only report and diff artifacts.
- Optional local CLI commands use GitHub's merge rules for an explicitly chosen KAVACH PR and require the reviewed head commit. Rollback opens a draft revert PR for a merged KAVACH proposal. The commands build on GitHub CLI and have tests for accepted and rejected commit bindings.

## Evidence to capture
The workflow grants `contents: read` only. [Hosted CI on `3c986a6`](https://github.com/prakharmsd/KAVACH/actions/runs/48356254208) passed the dashboard, regression fixture, and Docker checks. The revised workflow's first scheduled run and a GitLab-hosted run are pending. The auto-merge and rollback commands were not used to modify a live pull request during validation.
