# 02 — Plan

## MVP by 2026-12-18
- Strict TypeScript Node.js CLI for npm `package-lock.json` v2/v3, exact-pin PyPI, crates.io Cargo.lock v3/v4, and Go `go.sum`.
- OSV-backed findings, with explicit clean / findings / incomplete states.
- Controlled demo fixture and one upgrade path with checks before and after.
- Temporary Git worktree for upgrade trials; no destructive rollback in the source checkout and no automatic merge.
- Required local Next.js dashboard reading the structured report: findings, upgrade state, diff, check output, rollback reason, and PR summary.
- Tests, setup guide, public repo commit history, AGENTS.md, Evidence Pack, and runnable release.

## Future scope
Draft-only characterization-test proposals for the controlled fixture are complete. Broad automatic refactoring, arbitrary-repository repair, ecosystems beyond npm/PyPI/crates.io/Go, and PR creation remain future scope.

Read-only AST import impact analysis is implemented as a bounded, report-only feature. It finds direct JS/TS source references to packages already identified by the lockfile scan; it does not establish runtime reachability or change project files. `npm run impact -- fixtures/vulnerable-demo-app` reported one lodash reference in `index.js` and a complete source analysis.

Exact-pin PyPI `requirements.txt` scanning is available through CLI and dashboard uploads. It uses OSV.dev and the ecosystem-aware local cache, keeps the npm Registry fallback npm-only, and never runs project code. It does not resolve or claim coverage of transitive Python dependencies.

Cargo.lock v3/v4 scanning supports registry packages from crates.io through `npm run scan:cargo` and the dashboard. It uses OSV.dev and the ecosystem-aware local cache. Git and alternate-registry records are rejected as incomplete; path/workspace package records are omitted. No Cargo command or project code is executed.

Read-only Go module scanning is available through `npm run scan:go` and dashboard `go.sum` uploads. KAVACH parses module coordinates locally, sends only module names and versions to OSV.dev, and never runs Go commands or project code. Since Go may retain old module versions in `go.sum`, findings can include versions no longer selected by the active dependency graph; the report and UI disclose this limitation. No non-OSV Go fallback is configured. Successful lookups populate an exact-coordinate cache, not a full Go advisory database. The dashboard reports Go-only cache coverage and freshness, checks cached coordinates at most daily on dashboard visits, and leaves every cached-only result incomplete because its data may be stale; partial cache coverage also remains incomplete.

Draft-only characterization-test proposals are available for the controlled vulnerable demo fixture through `npm run test-proposals`. The CLI statically parses `index.js` and writes review prompts to `reports/test-proposals.json`; it does not execute source or proposed tests and does not edit the fixture. These proposals are syntax-derived suggestions, not verified requirements or runnable tests.

### User-project GUI scanning — implemented
- Keep the CLI as the direct path for automation and experienced users.
- The dashboard accepts supported npm `package-lock.json`, exact-pin PyPI `requirements.txt`, Cargo.lock v3/v4 crates.io, and Go `go.sum` inputs for read-only OSV scans.
- Accept the dependency file only; the scanner needs package coordinates rather than the full source tree.
- Keep per-project scan reports/history so a new scan does not silently replace prior results.
- Do not run install, test, or repair commands from the uploaded project. Any later upgrade workflow needs explicit opt-in, visible commands, and stronger process isolation than a Git worktree.

## Safety boundaries
- Scan is read-only by default.
- Run installation, test, and repair commands on the bundled fixture only unless the user explicitly opts in.
- A worktree is not an operating-system sandbox; do not claim it makes untrusted scripts safe.
- A passing check means only that the named check passed; it is not a guarantee of correctness.

## Architecture decisions
### Decisions recorded
- Keep additional package managers out of scope until their lockfile source and coordinate semantics can be verified.
- Run the first upgrade demo only against a fresh copy of the bundled fixture. The CLI does not accept arbitrary project paths or commands.
- Use `npm ci --ignore-scripts` and `npm install --ignore-scripts` in the controlled trial, run the named fixture test before and after, then compare OSV reports.
- Require both complete OSV scans and zero remaining lodash advisories before labeling the trial passed. Network failures remain incomplete.
- Capture the exact dependency diff and command outcomes before removing the temporary worktree. Never auto-merge.
- Git worktrees isolate repository changes but do not sandbox arbitrary code; fixture lifecycle scripts stay disabled.

## Upgrade decision checklist

- [x] Compare two or three tested candidates from the same saved baseline. Show before-and-after checks, verified advisory changes, installed dependency changes, and the recorded verdict for each version.
- [x] Show dependency chains in findings and carry a selected parent version into the trial form.
- [x] Show the first failed verification step and distinguish setup failures, baseline failures, and post-upgrade regressions.
- [x] Export a standalone release decision with check results, advisory evidence, and the dependency diff so reviewers can open it away from the original machine.

### Proposed upgrade features

- [x] **What would change this verdict?** Suggest a project-specific browser check for a saved npm trial. Let the maintainer edit and approve it, compare both versions in the GitHub Actions workflow, and show the updated verdict and the named results.
- [x] **Smallest verified upgrade.** Rank comparable tested candidates by advisory clearance, passing checks, and number of resolved dependency changes.
- [x] **Regression fingerprint.** Show the first recorded check that passed before the upgrade and failed afterward, with side-by-side results, saved Docker output, or a link to CI logs.

### Proposed competition demo

- [x] **Controlled two-candidate fixture.** Verify that both candidates clear the same baseline advisories and build successfully. Run the same signed-in project-list check against the baseline and each candidate. Save the passing and regression results.
- [x] **Let the judge pick the upgrade.** Connect the recorded fixture results to a dashboard choice. Reveal the suggested sign-in check and show the before-and-after evidence and resulting verdict.
- [x] **Offline replay.** Package the actual fixture trial results for both candidates, including verdicts, named checks, and before-and-after screenshots, so judges can explore either outcome without internet access. Label the replay Recorded run and show the original run timestamp.

## Remaining competition priorities

- [x] **Merge the comparison update.** [PR #6](https://github.com/prakharmsd/KAVACH/pull/6) merged after hosted CI and the required Footer Credit check passed.
- [x] **Combine the advisory and compatibility verdicts.** Show requested and verified installed versions, advisory changes, and named before-and-after check outcomes in the same card. Mark advisory clearance unverified when the runner provides no comparison.
- [x] **Merge the unified verdict.** [PR #7](https://github.com/prakharmsd/KAVACH/pull/7) merged after hosted CI and the required Footer Credit check passed.
- [x] **Verify the comparison on Land Acquisition.** Vite 6.4.4 and 6.4.6 passed the same build and Administrator sign-in form checks against Vite 5.4.21 on commit `abda2ce`. Verified lockfiles showed 31 dependency changes and nine cleared advisories for each. KAVACH ranked 6.4.6 first because 6.4.4 introduced an advisory. Both retained the same transitive source-map-js finding. [6.4.4 run](https://github.com/prakharmsd/Land_Acquisition_Platform/actions/runs/49015209399) · [6.4.6 run](https://github.com/prakharmsd/Land_Acquisition_Platform/actions/runs/49015212330)
- [x] **Add a browser test of KAVACH itself.** Playwright opens a saved fixture scan, verifies the candidate ranking and first regression, and downloads the Markdown report without GitHub sign-in or registry access.
- [x] **Refresh the evidence pack and release.** [KAVACH v0.2.0](https://github.com/prakharmsd/KAVACH/releases/tag/v0.2.0) includes the real comparison, History exports, offline replay, and browser test. The clean checkout and [hosted CI](https://github.com/prakharmsd/KAVACH/actions/runs/49016810405) passed. The release, source ZIP, and evidence links were verified without GitHub credentials.

## Supporting checks

- [x] **Critical user flow.** On December 16, 2026, Playwright signed in against the Land Acquisition backend with a disposable SQLite database. Vite 5.4.21 and 6.4.4 both returned HTTP 200 for sign-in and project-list requests and showed the same seeded project. A fresh OSV comparison of the saved Docker lockfiles found nine cleared, two remaining, and one introduced advisory.
- [x] **API or integration check.** The updated Vite workflow verifies HTTP 2xx and optional response text on the local preview in both phases. The workflow script passed a local success and expected-text failure test.
- [x] **Dependency resolution and lockfile check.** The hosted workflow checks the installed npm tree, including peer dependency problems. The dashboard flags changes outside the upgraded dependency tree and verifies clearance of a selected transitive advisory across the installed lockfiles.
- [x] **Project-defined required checks.** The GitHub Actions trial can require the project's test, typecheck, or lint scripts and a local API assertion alongside its build and browser checks. Missing required evidence is inconclusive.
- [x] Run a required API assertion on a live target. The Land Acquisition workflow authenticated against a disposable backend and checked the seeded project list before and after the Vite 5.4.21 → 6.4.6 upgrade. The full browser sign-in and project-list check also passed in both jobs. [Hosted run](https://github.com/prakharmsd/Land_Acquisition_Platform/actions/runs/49796898563)
- [x] Verify a parent upgrade that clears a remaining transitive advisory. A Vite-scoped npm override upgraded PostCSS from 8.5.28 to 8.5.35 while holding Vite at 6.4.6. The installed `source-map-js` moved from 1.2.1 to 1.3.0 and the fresh OSV comparison cleared GHSA-68fv-2mgg-jv7q. The `semver` finding remained and no new advisory appeared. Production builds, browser sign-in, the seeded project list, and an authenticated API assertion passed locally on both versions.
- [x] Investigate the remaining Land Acquisition `semver` finding. On top of the disposable PostCSS candidate, scoped overrides under `@babel/core` and `@babel/helper-compilation-targets` resolved `semver` at 6.3.2. OSV cleared GHSA-rfgr-cjwv-66j6 with zero remaining or introduced findings. Both production builds and the sign-in, seeded project list, and authenticated API checks passed locally.

## On hold until approved

- [ ] Record and review the three-minute walkthrough.
- [ ] Verify the Google Form details and submit when the owner gives the order.

## Optional follow-on work

- [x] **Explain suggested checks.** The dashboard can read a fingerprint-matched local folder and list static source references to vulnerable dependencies so maintainers can select an affected behavior to check.
- [x] **Export portable verification evidence.** Versioned upgrade JSON includes check settings and results, advisory changes, commit and lockfile digests when verified, and the saved diff. It omits dashboard-local paths and URLs.
- [x] **Expand read-only npm coverage.** Scan public registry npm v1 lockfiles and show direct workspace ownership for v2/v3 findings. Trials still require v2/v3 evidence and workspace trials remain future work.
- [x] **Expand targeted migrations and project fixtures.** Propose the minimatch v10 named import for the supported older versions and copy bounded SQL and GraphQL fixtures into offline Docker checks.
- [x] Add hosted npm workspace trials and runtime versus development dependency labels. Trials bind the selected workspace and its resolved package location to the verified root lockfiles. Findings use npm lockfile scope labels to distinguish runtime, development-only, and optional or mixed entries.
- [x] Verify the workspace upgrade flow on Docker Desktop’s Linux engine. On December 16, 2026, a disposable `packages/web` workspace passed `npm test` before and after upgrading `uuid` from 8.3.1 to 8.3.2. KAVACH returned `project-tests-passed`.
- [x] Verify workspace upgrade flow on GitHub Actions. The selected Vite workspace resolved `is-number` 7.0.0 and both sibling workspaces stayed on 6.0.0. Before-and-after builds, browser checks, and the required HTTP assertion passed. [Hosted run](https://github.com/prakharmsd/KAVACH/actions/runs/49801564516)
- [x] Add local Docker workspace selection, static runtime import traces from a project entry, Gradle buildscript lock scanning, an lru-cache v9 import proposal, and Astro, Svelte, and Vue build snapshot support.
- [x] **Move the historical compatibility estimate into Advanced.** Put the estimate and its sample-size explanation in a collapsed disclosure on saved Docker and CLI trial views.
- [x] Add a Next.js hosted trial preset for single-package npm projects. It builds the project and starts the production server on loopback for the same browser and optional API checks used for Vite.
- [ ] Verify the Next.js preset in a hosted BlogHub trial with disposable data.
- [x] Verify live GitHub rerun history and scheduled CI. The hosted npm workspace trial passed on attempts 1 and 2 of the same run. The scheduled KAVACH validation job also passed. [Workspace rerun](https://github.com/prakharmsd/KAVACH/actions/runs/49801564516/attempts/2) · [Scheduled CI](https://github.com/prakharmsd/KAVACH/actions/runs/49393009928)
- [x] Verify the GitLab template on a Linux shell runner tagged `kavach-docker`. A private GitLab Self-Managed pipeline and its `kavach-upgrade` job passed. GitLab published the trial report and proposal diff. [Run and artifact details](07-ship.md#gitlab-self-managed-verification)
- [x] Import GitLab trial artifacts into local History with the supplied job URL and SHA-256 hashes. The dashboard identifies the result as a GitLab import and shows its recorded checks.
- [x] Verify footer touch interaction in Chrome with Pixel 7 emulation. The first tap opens both profile links and an outside tap closes the preview.
- [x] The owner verified the footer card opens on the first tap, both profile links work, and an outside tap dismisses the card on a physical phone.
- [x] The owner verified the tap-to-ignite animation on a physical phone after the touch-input fallback was updated.
- [x] Add read-only deno.lock v4/v5 npm scans and propose the rimraf v6 named import for the supported v4 migration.
- [x] Add Yarn Classic v1 public-registry scans, lru-cache v6-to-v11 named import proposals, and a SvelteKit Node-adapter preset.
- [x] Verify the SvelteKit preset with the workspace fixture and `adapter-node` on GitHub Actions. Both builds, browser checks, and required HTTP assertions passed, and the uploaded lockfiles verified the selected workspace upgrade. [Hosted run](https://github.com/prakharmsd/KAVACH/actions/runs/49801576483)
- [x] Add read-only Gradle Maven-coordinate scans, minimatch v11 named import proposals, and an Astro standalone Node-adapter preset.
- [x] Verify the Astro preset with the workspace fixture and the standalone Node adapter on GitHub Actions. Both builds, browser checks, and required HTTP assertions passed, and the uploaded lockfiles verified the selected workspace upgrade. [Hosted run](https://github.com/prakharmsd/KAVACH/actions/runs/49801570692)
- [ ] Expand dependency formats, targeted migration rules, and upgrade verification across additional project types.
- [x] Scan exact pins from `requirements-dev.txt` and `requirements-test.txt` and follow emitted `.js` references to matching `.tsx` source in static entry traces.
- [x] Accept Bundler's `gems.locked` in the scanner, propose a named import for `glob` 9 → 10, and extend static entry traces to TypeScript import-equals and dynamic imports with plain template literals.

## Super optional

- [ ] Set up an owner-controlled signing key for the private authorship record and future release tags. The encrypted record is already saved locally. Signing can wait until the owner chooses to set up a key.
