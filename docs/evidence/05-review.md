# 05 — Review

## Codex parallel review
Two read-only Codex subagents reviewed the MVP/evidence plan and worktree/npm safety boundaries; neither changed files.

### Decisions adopted
- Treat a Git worktree as file isolation, not an OS/process sandbox.
- Keep install, tests, and repair on the controlled fixture for this MVP. Arbitrary targets remain read-only unless real OS-level isolation is added.
- Require a committed clean baseline, show exact commands/results, cap repair attempts, and preserve the failure report before removing an owned worktree.
- Describe results as named checks passed, not as a safety guarantee.
- Build the Evidence Pack through the lifecycle, including a model/effort log without inventing missing metadata.

## Review status
The Codex CLI review command could not run because this Windows session reports that it cannot locate a Codex home directory. This is recorded as a tooling limitation, not as a review pass. Manual review found that cleanup accepted any branch with the Kavach prefix; cleanup now binds the branch to the exact trial ID, with a regression test. A full review still remains before shipping.
