# KAVACH Contributor Guide

## Mission
KAVACH helps maintainers understand npm dependency vulnerabilities and review a proposed upgrade with project-specific verification evidence. The MVP includes a CLI and a local Next.js dashboard.

## Scope
- MVP supports npm `package-lock.json` v2 and v3, exact-pin PyPI `requirements.txt`, Cargo.lock v3/v4 records from the default crates.io registry, and Go `go.sum` module records. Clearly reject or report incomplete for unsupported formats and sources.
- PyPI scanning never resolves Python environments or runs setup code. Cargo scanning never runs Cargo or project code; unsupported Git and alternate registry sources make the scan incomplete. Go scanning reads `go.sum` only and never runs Go or project code; disclose that retained module versions may be included. The npm Registry fallback is npm-only.
- Scanning is read-only and uses OSV. A network or API failure is an incomplete scan, never a clean result.
- The local advisory cache stores exact package/version results from successful advisory-provider queries (OSV.dev, plus npm Registry for the npm fallback); it is not a full ecosystem database. Cached-only results may preserve findings but must remain incomplete because cached data can be stale. Offline use requires exact cache coverage for every scanned coordinate.
- The dashboard's manual cache update uses the selected dependency file; automatic refresh checks previously cached coordinates at most once per day when the dashboard is opened. Report cache counts and timestamps by ecosystem so Go cache coverage is not confused with other ecosystems.
- The dashboard may accept a user-provided supported dependency file for read-only scanning; cap input size and package count, and send only package coordinates to OSV.dev. If OSV.dev fails for npm, the same coordinates may be sent to the npm Registry advisory fallback; disclose both destinations in the UI.
- Dashboard scans accept user-provided npm lockfiles, exact-pin PyPI requirements files, Cargo.lock files, or Go `go.sum` files and run read-only. The demo upgrade experiment uses the controlled fixture. The opt-in project trial CLI checks public npm dependency installations in a disposable Docker container without host mounts or install lifecycle scripts. Source migrations are local proposals. Offline Go scans may explicitly use a separate OSV ecosystem snapshot. Use an isolated Git worktree and never reset, delete, or auto-merge changes in the source checkout.
- The dashboard may also launch the opt-in project trial CLI for a fingerprint-matched npm project from a loopback origin after explicit approval for that run.
- Never execute scripts from an arbitrary target repository without explicit user opt-in. A Git worktree is not an OS sandbox.
- Codex-generated patches and tests are proposals. Show diffs and named check results; do not claim a passing test suite guarantees correctness.
- The dashboard reads the structured audit report as its source of truth.

## Engineering Rules
1. Write characterization tests before changing behavior.
2. Keep modules small and typed; use strict TypeScript and avoid `any`.
3. Do not add dependencies without a clear need.
4. Use argument arrays when spawning processes; do not build shell command strings from repository input.
5. Preserve error states and diagnostic logs in generated reports.
6. Record lifecycle evidence and model/reasoning choices as work happens. Do not invent interviews, test results, model names, or completed features.
7. Run `npm test`, `npm run typecheck`, and `npm run build` before declaring a milestone complete.

## Product Milestones
- Core: npm lockfile parser, OSV scanner, structured report, controlled upgrade trial, required dashboard.
- Future: draft characterization-test proposals, AST blast-radius analysis, broader self-healing, additional package ecosystems, and automated PR creation.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
