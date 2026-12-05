# 03 — Build log

## 2026-12-04
- Started implementation in the fresh Kavach workspace; it contained only `.git` and no commits.
- Confirmed Node.js v24.20.0 and npm 11.19.0.
- Inspected the Codex CLI help. The CLI is installed, but both review attempts failed because the runtime could not locate a Codex home directory. No CLI review result is claimed; Codex desktop and read-only review agents were used instead.
- Added project contributor rules, package scaffold, strict TypeScript/Vitest configuration, initial lockfile parser characterization tests, and initial Understand/Plan evidence.
- First test run: 6 passed, 1 failed because the parser sorted packages instead of preserving lockfile order. Corrected the implementation to preserve source order; later full-suite runs passed.
- Added OSV pagination/detail retrieval, scan status/report handling, a controlled lodash fixture, and an initial dashboard. Core tests passed: 14 tests. `npm run build` passed with Next.js 16.5.0.
- The first CLI invocation through `tsx` hit a Windows `uv_os_get_passwd` ENOMEM error in tsx's temporary-directory helper. Switched the CLI entry point to Node 24 native TypeScript stripping to avoid that runtime path; the CLI smoke test subsequently passed.
- Fixture install revealed that the hand-written package integrity value was wrong; regenerated `package-lock.json` through npm's official registry metadata and installed the controlled fixture with lifecycle scripts disabled.
- CLI smoke test succeeded against the controlled fixture using the real OSV service: 1 package scanned, 1 vulnerable package, 4 advisory records, report written locally. OSV returned per-advisory fixed versions ranging from 4.17.21 to 4.18.0; the upgrade trial must select a version that addresses all findings, not only the first advisory.
- Local dashboard was opened and visually inspected with the real fixture report. The first UI pass shows scan status, package counts, advisory links, fixes, and the not-yet-run upgrade trial.
- Next.js 16 generated contributor guidance in `AGENTS.md`; read the installed App Router, Server/Client Components, and CSS guides before continuing dashboard work.
- Added isolated Git worktree creation and guarded cleanup. Focused tests passed: clean baseline isolation, dirty source refusal, and cleanup path refusal.
- Full validation rerun after worktree changes: 17 root tests passed across 5 files; strict typecheck passed; controlled fixture test passed; production Next.js build passed.
- A later live OSV smoke-test retry returned `fetch failed`; the CLI correctly wrote an `incomplete` report rather than reporting zero findings. Live API availability is intermittent and the earlier successful finding report remains evidence of integration, not a deterministic result.
- Refreshed the dashboard after the failed retry and verified it displays `Scan incomplete`, the network error, and zero findings without labeling the result clean.
- Implemented `npm run trial` for the bundled fixture only. The first attempt was blocked by sandbox network `EACCES` and recorded a failed install; rerunning with network access succeeded with lifecycle scripts disabled.
- Successful trial evidence: baseline OSV status `findings` (1 vulnerable package), baseline fixture test passed, exact lodash update from 4.17.20 to 4.18.1, post-upgrade fixture test passed, and OSV status `clean` (0 vulnerable packages). The generated diff changes only the fixture's package manifest and lockfile. The temporary worktree was removed; the source fixture remains unchanged.
- The latest local trial report is `reports/trial-report.json` and is git-ignored. The dashboard loads the report to show command outcomes, before/after scan states, the dependency diff, and PR summary.
- Added npm Registry bulk advisory lookup as a fallback when OSV.dev cannot be reached. KAVACH sends the same package-name/version coordinates to the fallback (not the lockfile), semver-matches advisories to each locked version, and records the responding source in the report. If both services fail, the report remains incomplete.
- Manual code review found and fixed a worktree cleanup branch-binding issue. Cleanup now requires the exact trial ID in the branch name; the regression test passes.
- Trial evidence is now written to the local report before the owned worktree is removed, then updated with any cleanup outcome.
- Re-ran the standalone fixture scan with registry/OSV network access after the sandbox-blocked attempt. It returned `findings` for 1 vulnerable package and 4 advisories; the dashboard now shows those findings beside the successful trial’s `findings` → `clean` before/after result.
- Published the public repository and inspected hosted CI. Root tests, typecheck, build, and fixture tests pass. The user-project dashboard and local scan history are now included. Latest hosted run [47370138069](https://github.com/prakharmsd/KAVACH/actions/runs/47370138069) completed successfully with 27 tests; the route uses explicit parameter typing so typecheck also passes before Next.js generates route types.
- Completed the local advisory cache, refresh control, history deletion/clear controls, and Simple/Detailed/Technical report views. Added an installed-version-aware fix suggestion so KAVACH prefers the smallest applicable patch in the installed major version.
- Added an animated “Made by prakharmsd” GitHub profile link in the dashboard footer. Verified its rendered accessible name and link in the browser; motion is disabled when the user requests reduced motion.
- Current local validation after cache-test isolation: `npm test` — 27 passed across 8 files; `npm run typecheck` — passed; `npm run build` — passed with Next.js 16.5.0; `npm test --prefix fixtures/vulnerable-demo-app` — 1 passed.
- Clean local clone of commit `0fd7c3d`: `npm ci` passed; `npm test` passed (27 tests); `npm run typecheck` passed; fixture `npm ci --ignore-scripts` passed; fixture test passed (1 test); `npm run build` passed. The fixture test was intentionally run only after its locked dependencies were installed, matching CI.
- GitHub Actions run [47391754804](https://github.com/prakharmsd/KAVACH/actions/runs/47391754804) failed on `ad60f69` because an offline-scan test inherited the real local advisory cache. Isolated upload and project-scan tests under temporary cache paths. Hosted run [47394441645](https://github.com/prakharmsd/KAVACH/actions/runs/47394441645) passed on `f6dea86`.
- Added a maker profile preview with hover, keyboard focus, and tap-to-toggle behavior. The local browser preview shows GitHub and LinkedIn links; reduced-motion preferences disable its animations.
- Follow-up pointer testing found that the preview could close when moving across the original 13px gap. Positioned the panel directly against its trigger and removed the vertical opening transform; the regression test, typecheck, and build pass.
- Added read-only Cargo.lock v3/v4 scanning for crates.io registry packages in the CLI and dashboard. Git and alternate registries fail incomplete, path/workspace packages are omitted, and no Cargo command or project code is run. No live OSV request was made for this extension.

## Model and reasoning-effort log
Record actual model and effort for meaningful work sessions when available in the Codex UI. Do not infer or fabricate unavailable metadata.
