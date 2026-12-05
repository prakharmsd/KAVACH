# KAVACH Contributor Guide

## Mission
KAVACH helps maintainers understand npm dependency vulnerabilities and review a proposed upgrade with project-specific verification evidence. The MVP includes a CLI and a local Next.js dashboard.

## Scope
- MVP supports npm `package-lock.json` v2 and v3 only. Clearly reject unsupported formats.
- This future-scope extension also accepts exact-pin PyPI `requirements.txt` files. It uses OSV.dev and the local cache; never resolve Python environments or run their setup code. The npm Registry fallback is npm-only.
- Scanning is read-only and uses OSV. A network or API failure is an incomplete scan, never a clean result.
- The dashboard may accept a user-provided npm lockfile for read-only scanning; cap input size and package count, and send only package coordinates to OSV.dev. If OSV.dev fails, the same coordinates may be sent to the npm Registry advisory fallback; disclose both destinations in the UI.
- Dashboard scans accept user-provided npm lockfiles or exact-pin PyPI requirements files and run read-only. Upgrade experiments are limited to the controlled demo fixture. Use an isolated Git worktree and never reset, delete, or auto-merge changes in the source checkout.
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
- Future: generated characterization tests, AST blast-radius analysis, broader self-healing, more package ecosystems, and automated PR creation.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
