# 04 — Test

## Test strategy
- Unit-test lockfile parsing, OSV request/response handling, pagination, advisory hydration, report status, and scan failure states.
- Keep live OSV calls out of unit tests by injecting a fetch implementation.
- Run the demo fixture tests separately from the root suite.
- Treat live API smoke tests as evidence of current integration only; they are not deterministic unit tests.

## Recorded runs — 2026-12-04
- Initial red run: 6 passed, 1 failed; expected lockfile order was not preserved. The implementation was corrected to retain source order.
- `npm test`: 27 passed across 8 files, including isolated worktree lifecycle, uploaded-lockfile parsing, scan history, and same-origin route handling.
- `npm run typecheck`: passed.
- `npm test --prefix fixtures/vulnerable-demo-app`: 1 passed.
- `npm run build`: passed with Next.js 16.5.0.
- `npm run typecheck`: passed after the dashboard and same-origin upload changes.
- `npm run build`: passed after the dashboard and same-origin upload changes.
- `npm run trial`: passed end-to-end on the controlled fixture; baseline OSV findings changed to clean after lodash 4.18.1, and both named fixture test runs passed.
- `npm run scan -- fixtures/vulnerable-demo-app`: live OSV smoke test found 1 vulnerable package and wrote a local report. The result is recorded in `docs/evidence/03-build.md`; the report itself is ignored by Git.
- Dashboard upload smoke test: the bundled `package-lock.json` was accepted and a report was saved to local history. The OSV request failed in this environment; KAVACH correctly recorded `incomplete` instead of reporting a clean scan.
- Hosted CI: [run 47370138069](https://github.com/prakharmsd/KAVACH/actions/runs/47370138069) passed on commit `d9cb799` with 8 test files and 27 tests.
- Current local run after isolating advisory caches in upload and project scan tests: `npm test` — 27 passed across 8 files; `npm run typecheck` — passed; `npm run build` — passed; `npm test --prefix fixtures/vulnerable-demo-app` — 1 passed.
- Fresh local clone of `0fd7c3d`: `npm ci`; root tests (27); typecheck; fixture dependency install with `--ignore-scripts`; fixture test (1); production build — all passed.
- Hosted run [47391754804](https://github.com/prakharmsd/KAVACH/actions/runs/47391754804) failed on `ad60f69`: the offline upload-scan test unexpectedly read the developer machine's populated local cache. Tests now use temporary cache paths to keep machine data out of test outcomes. Hosted run [47394441645](https://github.com/prakharmsd/KAVACH/actions/runs/47394441645) passed on `f6dea86`.
- Evidence-only commit `b95d1d6` also passed hosted CI: [run 47394966319](https://github.com/prakharmsd/KAVACH/actions/runs/47394966319).
- 2026-12-05 impact-analysis validation: `npm test` — 30 passed across 9 files; `npm run typecheck` — passed; `npm run build` — passed; `npm run impact -- fixtures/vulnerable-demo-app` — findings, complete source analysis, one lodash reference in `index.js` linked to four advisory IDs. Hosted CI for commit `f5fbd28` is pending.
- 2026-12-05 PyPI extension validation: `npm test` — 40 passed across 11 files; `npm run typecheck` — passed; `npm run build` — passed; `npm run scan:pypi -- --help` — passed. PyPI scanner/route dispatch, normalized exact pins, OSV ecosystem coordinates, local cache isolation, and report ecosystem/fix handling are covered by mocked tests. No live PyPI provider scan was run in this environment.
- 2026-12-05 fixture test-proposal generator: tests were added first and confirmed red because the module was absent. Final `npm test` — 43 passed across 12 files; `npm run typecheck` — passed; `npm run build` — passed; `npm run test-proposals` — produced four proposals for `summarizeOrder`. The CLI report records source/test execution as false and fixture modification as false. The first full test run was concurrent with the production build and one existing worktree test hit its 5-second timeout; an isolated rerun passed all tests.
- 2026-12-05 profile preview and crates.io support: focused checks — 12 passed across 4 files; full `npm test` — 49 passed across 14 files; `npm run typecheck` — passed; `npm run build` — passed; `npm run scan:cargo -- --help` — passed. Mocked Cargo tests confirm registry coordinate dispatch, cache ecosystem separation, and that unsupported Git sources return incomplete without contacting OSV. The footer preview links and toggle are covered by server-rendered markup tests and were verified in the local browser. No live crates.io advisory query was run.
- 2026-12-05 footer hover-gap fix: `npm test -- --run tests/maker-profile.test.ts` — 2 passed; `npm run typecheck` — passed; `npm run build` — passed. The preview now touches its trigger and opens without a translating animation that could create a temporary hover gap.
- 2026-12-05 footer sci-fi animation: `npm test` — 51 passed across 14 files; `npm run typecheck` — passed; `npm run build` — passed; `git diff --check` — passed. Live browser inspection confirmed the scanline stays within the profile card. Added regression checks for scanline motion and reduced-motion handling.
- 2026-12-05 vertical footer scanline: `npm test -- --run tests/maker-profile.test.ts` — 3 passed; standalone `npm test` — 51 passed across 14 files; `npm run typecheck` — passed; `npm run build` — passed. The first full test run overlapped with typecheck and one worktree test timed out; the standalone rerun passed. Live dashboard inspection confirmed the line travels from top to bottom within the profile card.
- 2026-12-05 maker-card cinematic reveal: focused maker-profile checks — 4 passed; `npm test -- --maxWorkers=1 --isolate=false` — 52 passed across 14 files; `npm run typecheck` — passed; `npm run build` — passed. Live dashboard inspection confirmed the holographic grid/sweep and animated perimeter. Earlier outside-click inspection confirmed dismissal clears the pinned state.
- 2026-12-05 upload-route limits: malformed package-lock JSON returns 400; an over-limit chunked request without `Content-Length` returns 413 and cancels the stream. `npm test -- --maxWorkers=1 --isolate=false` — 54 passed across 14 files; `npm run typecheck` — passed; `npm run build` — passed.

## Follow-up coverage
Add route-level tests for oversized streamed requests and malformed request bodies. Repeat a successful dashboard lockfile upload from a clean checkout with live advisory access; this checkout validation covered install, tests, typecheck, build, and the fixture test.

## 2026-12-05 clean-checkout and upload-boundary verification
- Latest pushed commit `a2683e2` (`Add cinematic maker HUD and upload guards`): `npm ci`, `npm test -- --maxWorkers=1 --isolate=false` (54 passed across 14 files), `npm run typecheck`, and `npm run build` all passed from fresh clone `KAVACH-clean-a2683e2`.
- Added malformed JSON and oversized streamed upload coverage. The oversized request test confirms the stream is cancelled after the size cap is crossed.
- Dashboard upload from the fresh clone reached OSV.dev successfully for the bundled demo fixture: 1 locked package (`lodash@4.17.20`), 4 advisories, status `findings` / review required, and fix suggestions present. This is a live integration smoke check, not a repeatable unit test.
- `npm run trial` in the fresh clone passed for the controlled fixture: lodash `4.17.20` → `4.18.1`, with named checks and before/after scan evidence.
- Hosted GitHub Actions for `a2683e2` passed: [run 47521768271](https://github.com/prakharmsd/KAVACH/actions/runs/47521768271).
- Reviewed dashboard screenshot: [`kavach-clean-checkout-report.png`](kavach-clean-checkout-report.png). A three-minute video recording remains to be captured with a recorder available in the environment.

## 2026-12-05 local remediation-draft export
- Added three tests before implementation for an advisory-backed Markdown draft, clean/incomplete scan rejection, and Markdown table escaping.
- Initial focused run failed because the draft builder did not exist; after implementation `npm test -- --run tests/remediation-draft.test.ts` passed (3 tests).
- Full `npm test -- --maxWorkers=1 --isolate=false` passed (57 tests across 15 files); `npm run typecheck` passed; `npm run build` passed.
- The dashboard export is a local file download only. No arbitrary project data is edited, no project command is run, and no GitHub PR is created.

## 2026-12-05 controlled fixture trial selection
- Added four tests before implementation for default lodash selection, selecting a direct fixture dependency and exact version, rejecting packages outside the fixture or invalid/unchanged versions, and rejecting repository-path/command CLI options.
- `npm test -- --run tests/trial-options.test.ts` — 4 passed. `npm run trial -- --help` — passed.
- The first `npm run trial` attempt hit a Windows EPERM while npm accessed its local cache before the upgrade; the same bundled-fixture trial then passed with registry/cache access: lodash `4.17.20` → `4.18.1`, fixture checks passed, and the after-scan was clean.
- Full `npm test -- --maxWorkers=1 --isolate=false` — 61 passed across 16 files; `npm run typecheck` — passed; `npm run build` — passed.
- Additional explicit `lodash@4.18.0` end-to-end selection: fixture install and baseline test passed, but npm update timed out after 120 seconds. A subsequent default trial retry timed out during `npm ci`; the report preserved `ETIMEDOUT`. The option resolver tests cover selection and advisory-fixed-version eligibility without live network dependence.

- Final deterministic validation after adding the advisory-fix eligibility guard: `npm test -- --maxWorkers=1 --isolate=false` — 62 passed across 16 files; `npm run typecheck` — passed; `npm run build` — passed. Typecheck initially identified use of an unavailable SemVer helper; it was replaced with the supported `compare` API and all checks were rerun successfully.
- Go `go.sum` characterization tests cover path escaping, `/go.mod` deduplication, malformed records, limits, OSV Go coordinates, omitted checksums, and incomplete provider behavior. `npm test -- --maxWorkers=1 --isolate=false` — 68 passed across 17 files; `npm run typecheck` — passed; `npm run build` — passed; `npm run scan:go -- --help` — passed. No live Go advisory scan was run.

## 2026-12-06 offline Go cache clarity
- Added characterization tests for per-ecosystem exact-cache counts/timestamps, complete Go cache fallback preserving findings while remaining incomplete, and partial-cache coverage remaining incomplete. The initial focused run failed on the pre-change behavior (cache status lacked ecosystem grouping; exact cached Go fallback reported `clean`).
- After the cache-status and fallback changes, `npm test -- --maxWorkers=1 --isolate=false tests/advisory-cache.test.ts tests/go-sum.test.ts` passed (10 tests), and `npm run typecheck` passed. A follow-up characterization test exposed that a recent cache update in one ecosystem could postpone stale entries in another; the test failed before the refresh-age calculation was corrected.
- Added npm cache fallback coverage to verify that stale cached findings remain visible but do not become a clean result. Focused run `npm test -- --maxWorkers=1 --isolate=false tests/scan.test.ts tests/go-sum.test.ts tests/advisory-cache.test.ts` passed (16 tests).
- The first full-suite run had 70/71 passing; one existing Git worktree test exceeded its 5-second timeout. Rerun with `npm test -- --maxWorkers=1 --isolate=false --testTimeout=15000` passed all 73 tests across 17 files after adding the refresh-age and npm cached-fallback regression tests. `npm run typecheck` and `npm run build` passed with Next.js 16.5.0; `git diff --check` passed.
- The user ran the live Go CLI sample from PowerShell: OSV returned an empty result for `github.com/google/uuid@v1.6.0`; KAVACH completed with status `clean`, one package scanned, and zero vulnerable packages. This is a one-coordinate sample scan, not a scan of the user's project or a guarantee of security.

Local verification on 2026-12-06: 76 tests across 18 files passed, along with typecheck and the production build. The OSV Go archive indexed 1,685 module names. Offline lookup returned zero matches for the UUID sample and 30 matching advisory IDs for golang.org/x/net v0.7.0. A temporary uuid@3 project produced a manifest and source diff targeting 8.3.2, with the original source left intact. The Linux container smoke check is configured in CI and awaits a push.

## Hosted verification and expanded coverage
Commit 1781aab passed [hosted CI including the Docker trial](https://github.com/prakharmsd/KAVACH/actions/runs/47648455832). The Linux runner installed the fixture baseline, upgraded lodash to 4.17.21, ran npm ls, and checked the resolved version. This verifies the dependency trial on the bundled fixture. Application test execution inside user-project trials remains future work.

## Additional migration rules and formats (local validation)
The Lodash 3→4 preview rewrites named contains and compose imports and preserves local bindings. Dashboard upload and scan:file accept npm shrinkwrap, NuGet locks and tagged Composer releases. All 79 tests passed across 19 files, as did typecheck and the production build. Live CLI samples returned findings for Newtonsoft.Json 12.0.1 and lodash 4.17.20, and zero matching advisories for monolog/monolog 2.9.1. Each sample contained one package version.

## Optional upgrade workflows and compatibility estimates
Local validation passed with 84 tests across 21 files, TypeScript checking, and the Next.js production build. Tests exercise container command ordering, import rewrites, insufficient history, observed outcome rates, review digest rejection, base-branch drift, and draft creation with a simulated GitHub API. The Linux CI fixture now opts in to baseline and upgrade project tests. This expanded Docker step awaits a hosted run. No live PR was published. Earlier hosted Docker evidence covers the dependency-only trial.
