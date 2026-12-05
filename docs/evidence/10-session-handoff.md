# KAVACH session handoff — 2026-12-05

## Saved project state
- Public repository: https://github.com/prakharmsd/KAVACH
- Active branch: `codex/kavach-mvp`
- Latest pushed feature commit: `b810da0` (`Reject downgrade targets in fixture trials`)
- Hosted CI passed for `b810da0`: [run 47541984248](https://github.com/prakharmsd/KAVACH/actions/runs/47541984248).
- Uncommitted local future-scope work adds read-only Go `go.sum` scanning in the CLI and dashboard. Local validation is 68 tests across 17 files, typecheck, build, and CLI help passing. No live Go advisory scan was run; this work has not been pushed.
- Personal reports and advisory cache are ignored by Git.

## Implemented and validated
- npm lockfile v2/v3 CLI and dashboard scans; OSV.dev, npm Registry fallback, and exact-version local advisory cache.
- Dashboard scan upload, Simple/Detailed/Technical reports, local scan history controls, and cache refresh controls.
- Controlled lodash upgrade trial for the bundled fixture only.
- Controlled trial now accepts a selected direct fixture dependency and exact version; default remains lodash 4.18.1. Upgrade trials stay fixture-only.
- Fix recommendations prefer the smallest applicable fixed version in the installed major line.
- Animated footer credit links to `https://github.com/prakharmsd`, with keyboard focus styling and reduced-motion support.
- Footer hover/focus/tap preview links to GitHub and LinkedIn.
- Read-only Cargo.lock v3/v4 crates.io scanning in CLI and dashboard; unsupported Git/alternate sources report incomplete.
- Read-only Go `go.sum` scanning in CLI and dashboard; only module coordinates are sent to OSV and retained versions may be included.
- Latest local validation: 54 tests across 14 files; strict typecheck; production build.
- Clean-clone validation: dependency install, 27 root tests, typecheck, fixture dependency install with lifecycle scripts disabled, fixture test, and production build all passed. GitHub Actions subsequently passed on the pushed commits.
- Latest local validation: 49 tests across 14 files, strict typecheck, and production build passed. No live crates.io OSV scan was run.

## Remaining submission work
1. Record the three-minute walkthrough using [`09-demo.md`](09-demo.md); a clean-checkout screenshot already exists at [`kavach-clean-checkout-report.png`](kavach-clean-checkout-report.png).
2. The clean-clone live dashboard upload and fixture trial are complete. Malformed and oversized streamed upload tests are included. The user asked to keep the Google Form paused until they give the order; do not continue or submit it before then.

## Future scope discussion
The user resumed future-scope work. Implemented bounded JS/TS import impact analysis (`npm run impact`) and exact-pin PyPI `requirements.txt` scanning via `npm run scan:pypi` plus the dashboard. PyPI OSV queries and the local cache are ecosystem-aware; npm fallback stays npm-only. Python scanning only reads exact pins and never resolves an environment or runs project code. The impact analyzer parses source locally and marks skipped or malformed files as partial. Current local checks: 40 tests passed, typecheck passed, production build passed; PyPI scan and ecosystem-specific cache/report behavior have mocked tests. The local dashboard is open at `http://127.0.0.1:3000/` and `npm run dev` is running. More ecosystems need a prioritized target and package-manager-specific parser; arbitrary-project repair must remain disabled until execution has explicit opt-in and stronger isolation than a Git worktree. Automatic PR creation needs GitHub authorization and a separately reviewed publishing flow.

Draft-only characterization-test proposals are implemented for the controlled demo fixture through `npm run test-proposals`. They are written to ignored local output `reports/test-proposals.json` and must not be treated as generated or verified tests. The dashboard footer now has a keyboard-accessible, animated profile preview for GitHub and LinkedIn. Cargo.lock v3/v4 scanning for crates.io packages is available in the CLI and dashboard; Git and alternate sources produce incomplete reports, and no Cargo command is run. Current validation: 49 tests across 14 files, typecheck, production build, and the Cargo CLI help smoke check passed. No live Cargo advisory query was run. Broad refactoring and arbitrary-project repair still require stronger execution isolation; PR creation requires a reviewed GitHub authorization flow.

## Product boundaries to preserve
- User-project lockfile scanning stays read-only; never execute scripts from an arbitrary uploaded project.
- `clean` is an advisory snapshot, not a security guarantee. Incomplete provider/cache coverage must never become clean.
- The Git worktree used for the fixture trial is not an OS sandbox.
- Keep local scan reports, cache contents, target repository paths, and credentials out of Git and demo recordings.

## Current local work — 2026-12-05
Go ecosystem scanning is the active future-scope addition. It parses `go.sum` locally and reads no Go source, invokes no Go toolchain, and sends module names and versions only to OSV.dev. Reports disclose that retained versions may be present. Validation: 68 tests across 17 files, typecheck, production build, and Go CLI help pass; no live Go advisory scan was run. The work is local and unpushed; ask the user before pushing.
