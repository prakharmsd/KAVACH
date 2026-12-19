# KAVACH

KAVACH helps developers inspect dependency risk and review a controlled upgrade using project-specific evidence. Use the CLI or local dashboard to scan npm v2/v3 lockfiles, NuGet `packages.lock.json`, Composer `composer.lock`, PyPI `requirements.txt` and `Pipfile.lock`, Cargo.lock v3/v4, Go `go.sum`, and Ruby Bundler `Gemfile.lock`.

## Three-minute walkthrough

https://github.com/user-attachments/assets/6a661267-6356-4fae-af1f-473cfc5c6938

[Download the full-quality MP4](https://github.com/prakharmsd/KAVACH/releases/download/v0.3.3/KAVACH-Walkthrough.mp4) · [Walkthrough notes](docs/evidence/09-demo.md) · [Release](https://github.com/prakharmsd/KAVACH/releases/tag/v0.3.3)

## Status
Competition MVP in active development. KAVACH supports read-only npm, exact-pin PyPI, crates.io, and Go dependency scans, advisory-backed reports, a local dashboard and cache, and a controlled upgrade trial on the bundled fixture. It is not a guarantee of security or an automatic repair tool.

## MVP scope
- npm lockfile v2/v3, exact-pin PyPI `requirements.txt`, Cargo.lock v3/v4 crates.io, and Go `go.sum` scanning with OSV.dev; npm also uses the npm Registry advisory fallback. Each ecosystem uses an isolated exact-version cache.
- Local scan history for selected lockfiles; only package names and versions are sent to advisory providers.
- Read-only scanning by default; report network failures as incomplete.
- Controlled fixture for upgrade verification.
- Required Next.js dashboard backed by a structured report.
- Isolated worktree trials with human review and no automatic merge.

## Requirements
- Node.js 22.6 or newer (the CLI uses Node's native TypeScript stripping).
- npm.

## Development
```powershell
npm ci
npm test
npm run typecheck
npm run build
npm run scan -- fixtures/vulnerable-demo-app
npm run scan:pypi -- fixtures/python-demo-app
npm run scan:cargo -- <project-directory>
npm run scan:go -- <project-directory>
npm run impact -- fixtures/vulnerable-demo-app
npm run test-proposals
npm run trial
npm run dev
```

The scanner sends package names and versions from the selected dependency file to OSV.dev. If OSV.dev is unavailable, npm scans can use the npm Registry bulk advisory service. Successful scans refresh a local exact package/version advisory cache. The dashboard checks the cache on load and automatically refreshes known entries when any cached result is at least 24 hours old, with no more than one attempt per day. Use **Update local database** to explicitly refresh entries for the selected dependency file. Cached results can be shown only when every package/version has an exact entry, and any cached-only report remains **incomplete** because the cache may be stale. This is a query cache, not a full vulnerability database; Go cache counts and update times are shown separately. The full lockfile stays local. Reports, advisory cache, and scan history stay local and are ignored by Git.

`npm run impact -- <project-directory>` runs the read-only lockfile scan and then parses bounded JS/TS source files for direct static `import`, `export ... from`, `require("...")`, and literal `import("...")` references to packages with advisory findings. Add `--entry=src/index.ts` or set **Source entry file** in the dashboard to trace relative runtime imports from that entry. Type-only imports and `require.resolve` can still appear as direct references but do not contribute to the entry trace. The CLI writes `reports/impact-report.json`. Source stays local and is parsed without execution. The trace identifies a possible import path; conditional branches, generated code, aliases, or unsupported formats may affect actual runtime usage.

`npm run test-proposals` statically parses only the bundled `fixtures/vulnerable-demo-app/index.js` and writes draft characterization-test ideas to `reports/test-proposals.json`. These are review prompts inferred from source syntax, not generated runnable tests. KAVACH does not execute source or proposed tests and does not modify fixture files. Review the expected behaviors before turning a proposal into a test.

`npm run scan:pypi -- <project-directory>` reads only that directory's `requirements.txt`. Use the dashboard or `scan:file` for `requirements-prod.txt`, `requirements-dev.txt`, and `requirements-test.txt`. These inputs accept exact `name==version` pins, optional extras, and SHA-256 hashes. Names are normalized per PyPI rules. Ranges, markers, URLs, included files, and pip directives are rejected because KAVACH does not resolve Python environments. This scans only the exact pins present in the supplied file; it does not resolve or claim coverage of transitive dependencies. PyPI uses OSV.dev and the local cache; the npm Registry fallback applies only to npm. Scans are read-only and never run project setup scripts.

For a [Pipenv spec 6 lockfile](https://pipenv.pypa.io/en/stable/pipfile.html), upload `Pipfile.lock`, select it from a project folder, or run `npm run scan:file -- <path-to-Pipfile.lock>`. KAVACH scans exact pins across all dependency groups, including development dependencies, and deduplicates package versions. It checks every recorded pin regardless of environment markers. Files with alternate indexes, Git, URL or path dependencies, or unsupported pins yield an incomplete result. Scanning requires a single HTTPS public PyPI source with TLS verification and sends only package names and versions to OSV.dev.

For [Deno lockfiles](https://docs.deno.com/examples/dependency_lockfile_tutorial/) v4 and v5, upload `deno.lock` or use `npm run scan:file -- path/to/deno.lock`. Checks cover exact npm coordinates and assume those coordinates refer to the public npm registry. Files with JSR or remote imports retain npm findings and report incomplete coverage. KAVACH never invokes Deno during a scan.

For pnpm, upload `pnpm-lock.yaml` or run `npm run scan:file -- path/to/pnpm-lock.yaml`. KAVACH reads formats 5.3, 5.4, 6.0, 6.1, 9.0 and 13.0 and checks exact registry-style npm coordinates. Supported two-document files include the boot and project package tables. Use the root lockfile for a shared workspace. Workspace links do not supply advisory coordinates, and unsupported package sources make the scan incomplete.

For Python's standard lockfile, upload `pylock.toml` or run `npm run scan:file -- path/to/pylock.toml`. Format 1.0 is supported for exact pins with public PyPI artifacts. KAVACH checks the recorded versions across environments without evaluating markers or installing packages. Local, VCS, direct archive, and alternate-source entries make the report incomplete.

Upload `yarn.lock` for Yarn Classic v1 or Yarn Berry metadata versions 4, 5, 6, 8 and 10. Bun scans accept text `bun.lock` versions 0–2 and binary `bun.lockb` format 2 in the dashboard or via `npm run scan:file -- path/to/bun.lockb`. KAVACH reads supported npm registry resolutions without invoking Yarn or Bun. Unsupported sources make coverage incomplete.

Upload `poetry.lock` (format 2.0 or 2.1) or `uv.lock` (format 1) to scan exact PyPI pins across recorded groups and environments. KAVACH does not evaluate markers, resolve environments, or install packages. Unsupported external and local sources make a scan incomplete.

For [Gradle dependency locking](https://docs.gradle.org/current/userguide/dependency_locking.html), upload `gradle.lockfile` or `buildscript-gradle.lockfile`, or pass its path to `npm run scan:file`. KAVACH checks exact coordinates across the locked configurations against Maven Central advisory data. It does not run Gradle or inspect repository configuration. Changing versions such as snapshots and unsupported records make coverage incomplete. Scan each subproject's lockfile for its locked coordinates.

`npm run scan:cargo -- <project-directory>` reads only `Cargo.lock` v3/v4. It scans exact package versions sourced from the default crates.io registries. Path/workspace packages are omitted because they are not registry coordinates; Git and alternate-registry packages make the scan incomplete. KAVACH does not run Cargo, resolve dependencies, or execute project code. The dashboard supports the same lockfile upload.

`npm run scan:go -- <project-directory>` reads only `go.sum` and queries OSV.dev with the module paths and versions listed there. Successful lookups populate the exact-version local cache; offline cached results require complete coverage and are still marked incomplete because cached data may be stale. For previously unseen versions, use the separate offline archive mode documented below. It never invokes Go or executes project code. Go's `go.sum` can retain versions that are no longer selected by the active module graph, so findings for those entries should be checked against the project's current Go dependency graph. Checksum values are parsed locally and are not sent to OSV. The dashboard supports the same file and shows the Go cache count and last update.

To scan from the dashboard, run `npm run dev`, open `http://127.0.0.1:3000`, enter a project label, and choose a supported dependency file. The local server validates npm lockfile versions, exact PyPI pins, Cargo.lock sources, or Go `go.sum` records, plus file size and package count, before querying advisory providers. The dependency file is not sent to providers; only package names and versions are. Scans are stored locally in `reports/scans/`, with the current report also available as `reports/audit-report.json`.

`npm run trial` runs an upgrade against a fresh copy of the bundled demo fixture. By default it tests lodash 4.18.1; you can select another direct fixture dependency and exact target with `npm run trial -- --package <name> --version <exact-version>`. KAVACH validates that the package is declared in the fixture, creates a temporary Git worktree, installs dependencies with lifecycle scripts disabled, checks the baseline, applies the selected version, runs the fixture's named test, and compares OSV findings. Upgrade trials remain limited to the bundled fixture. The trial record (`reports/trial-report.json`) includes command results, a dependency diff, and a review summary. Network failures are shown as incomplete; passing tests are not a guarantee of correctness or security.

Select **Open upgrade demo** from the dashboard home or visit `http://127.0.0.1:3000/demo/upgrade` to view the latest saved fixture trial and its recorded time.

Dashboard uploads accept the supported dependency formats above, up to 8 MiB and 20,000 package records. KAVACH processes the file locally and never runs project scripts during a scan.

Open **History** from the dashboard. **Recent scans** shows up to 25 of the latest scans saved on this machine, with elapsed time and quick access to findings. Saved history stays visible after a refresh or server restart. **All saved results** shows the full locally saved history grouped by project, including scans, trial results, and a group for bundled demos. Open a result there to review it and download a PDF, Word (`.docx`), Markdown, or JSON report. GitHub Actions checks appear when KAVACH has retrieved and saved them. Deleting trials also removes those trials' recorded outcomes from future compatibility estimates.

## Scan status and data sent
- `findings`: an advisory matched one or more locked package versions.
- `clean`: no advisory matched in the available data snapshot; this does not prove the project is secure.
- `incomplete`: an online source failed or cached-only data was used. KAVACH never labels a cached-only scan clean, even when exact-coordinate coverage is complete.

KAVACH sends package names and exact versions to OSV.dev. When OSV.dev fails, it can send those same coordinates to the npm Registry advisory service. It never sends the uploaded lockfile or project source. When both services are unavailable, a complete exact-coordinate local cache can support an offline report; the report names the cache source and age.

## Current boundaries and future scope
The demo upgrade trial and characterization-test proposals use bundled fixtures. Dependency scanning and static import impact analysis are read-only. For a supported npm project, an explicitly approved project trial can compare checks and propose targeted source changes in a disposable environment. Review proposed changes in the generated diff before applying them.

For a completed scan with findings, **Export PR draft** downloads a local Markdown description with affected package versions, advisory IDs, supplied fix versions, and a review checklist. It is a human-review starting point only: exporting it does not update dependencies, run project checks, create a branch, or publish a pull request. Clean and incomplete scans cannot produce this draft.

The current three-minute walkthrough outline is in [`docs/evidence/09-demo.md`](docs/evidence/09-demo.md). Lifecycle and validation evidence is in [`docs/evidence/`](docs/evidence/).

Run `npm run demo:regression` to reproduce a caught regression. The bundled test lists project labels on Lodash 3.10.1 and fails after the same fixture upgrades to 4.17.21 because the new version removed `_.pluck`. KAVACH installs both versions in a disposable copy with lifecycle hooks disabled. Select **Open regression demo** from the dashboard home or visit `http://127.0.0.1:3000/demo/regression`. Reloading that page reads the most recently saved fixture result and its recorded time. The demo command succeeds when it reproduces the expected failure.

Run `npm run demo:candidates` to compare two pinned minimatch upgrades against the same bundled workspace. The command builds each version and checks that a sample user can sign in and open the active project list over loopback. It installs into disposable directories with lifecycle scripts disabled, scans the pinned lockfiles, and saves the results in `reports/candidate-demo.json`. On the dashboard, use **Bundled examples → Pick an upgrade**, select a candidate, and choose **Reveal check and verdict** to see the saved baseline and upgrade outcomes.

Choose **Offline replay** to view the bundled trial, including the original timestamp and side-by-side screenshots. A fresh checkout uses the bundled replay when it has no local recording. The running dashboard serves all replay assets locally. To refresh the bundled recording, run `npm run demo:candidates -- --record-replay "<absolute Chrome executable path>"`. The capture renders the real signed-in HTML responses from the fixture test, including any recorded failure, and records the SHA-256 hash of each screenshot.

## Evidence
The eight lifecycle artifacts are being built under `docs/evidence/`. Current validation and scope notes are in `01-understand.md` and `02-plan.md`.

With Google Chrome installed, run `npm run build` and `npm run test:browser` to exercise saved scan history, the candidate ranking, regression evidence, and Markdown download. The test runs on loopback port 3100 and cleans up its synthetic reports.

From a completed upgrade trial, **Download upgrade evidence (JSON)** exports versioned results and the saved diff. Lockfile fingerprints are included when the installed files were verified. Under **What would change this verdict?**, **Find source references for this scan** inspects the matching local project folder and lists static imports that can guide your next check.

Read-only scans also accept legacy npm v1 lockfiles with exact public registry tarballs. npm v2/v3 workspace reports identify packages declared directly by linked workspaces and show whether an installed package belongs to the runtime tree, is development-only, or has optional or mixed scope. These labels describe the installation tree. Check actual runtime usage and deployment separately. Isolated npm checks can include SQL and GraphQL fixture files, and migration proposals cover the named import for upgrades from older default-import versions of minimatch to v10.

## Offline Go and local upgrade proposals

Run `npm run db:go` with Python 3.9+ and internet access to download the [OSV Go ecosystem archive](https://google.github.io/osv.dev/data/). The updater builds a separate local module index and replaces it after the archive has been read successfully. Scan with `npm run scan:go -- --offline <directory>` or select the offline Go checkbox when uploading a go.sum. This mode checks previously unseen versions against explicit versions and semantic version ranges without sending package coordinates. Reports identify the archive timestamp. Missing, unsupported, or over-seven-day-old data yields an incomplete scan. Refresh the archive manually.

For a single-package public-registry npm project, use the following commands from KAVACH:

    npm run trial:project -- preview <project-directory> uuid 8.3.2
    npm run trial:project -- run <project-directory> uuid 8.3.2 --allow-container

Preview writes a proposed manifest and a unified diff under the printed reports/project-trials directory. For upgrades from uuid versions below 7 to majors 7 or 8, it also converts supported default imports such as `import makeId from "uuid/v4"` into named imports. Other migrations need manual review. Inspect proposal.diff and report.json before applying any changes.

Run mode requires Docker with Linux containers, public registry access and the official Node 24 image. It passes the manifest and lockfile into an ephemeral non-root container, installs the baseline, installs the target with lifecycle scripts disabled, and checks the resulting dependency tree. The report includes command outcomes and a proposed lockfile on success. The trial checks dependency installation and resolution. Application behavior and the generated source changes still require the maintainer's own verification. Source files stay on the host.

## NuGet, npm shrinkwrap and Lodash migration support

Upload `packages.lock.json` (NuGet v1/v2) or `npm-shrinkwrap.json` (npm v2/v3) in the dashboard, or run `npm run scan:file -- <dependency-file>`. NuGet scans check exact resolved Direct, Transitive and CentralTransitive package versions across target frameworks against OSV's NuGet catalog. Local project references and unsupported records produce an incomplete scan. The lockfile does not establish the origin of private packages. For npm shrinkwrap the existing npm advisory and fallback behavior applies.

For a Lodash 3 to 4 project trial, preview also proposes named import replacements for `contains` and `compose`, preserving local names and explicit aliases. Review the diff and test application behavior. See the [Lodash changelog](https://github.com/lodash/lodash/wiki/Changelog).
PHP composer.lock uploads and scan:file also check runtime and development packages with numeric tagged releases against OSV Packagist. Branch pins, local path packages and unsupported release strings produce incomplete scans. Public catalog matching assumes the locked name identifies the public package.

## Project tests, compatibility estimates and draft PRs

In the local dashboard, scan a project's `package-lock.json`, then open **Test an upgrade** in the resulting report. Enter the absolute path to the folder containing that lockfile, a direct dependency, and a newer exact version. Approve the tests and select **Run Docker trial**. The dashboard compares the lockfile fingerprint before running the CLI and saves the trial result with the scan. Rescan older reports once to capture their fingerprint. Linux Docker must be running on the dashboard host.

The dashboard detects `test`, `build`, and `typecheck` scripts in the matching project. Select **Run build check** or **Run type check** when the corresponding script is available. KAVACH runs the selected script before and after the upgrade, with npm pre/post hooks disabled and networking disconnected during verification. Build snapshots support HTML, stylesheets, and common image and font formats alongside the project source. Build and type-check results cover compilation and static checks. The compatibility percentage requires project tests and recorded outcomes.

Use `--run-project-build` or `--run-project-typecheck` with the project trial CLI to select either check.

Vulnerability scanning works without Docker. Local automated trials use Linux Docker. For Vite, Next.js, SvelteKit, and Astro projects, **Run on GitHub Actions without local Docker** runs the build and browser checks on a hosted runner:

1. Copy [kavach-frontend.yml](.github/workflows/kavach-frontend.yml) to `.github/workflows/` on your project's default branch. The ref you choose for the trial must also contain the workflow and the scanned npm lockfile.
2. Sign in with `gh auth login` on the machine running KAVACH and use an account with Actions write access to the target repository.
3. Open the saved npm scan, choose the GitHub Actions option, and enter the repository, ref, project path, dependency and target version. Choose **Vite** for its preview server, **Next.js** for `next start`, **SvelteKit (Node adapter)** for the default [adapter-node build output](https://svelte.dev/docs/kit/adapter-node), or **Astro (standalone Node adapter)** for the default [standalone server output](https://docs.astro.build/en/guides/integrations-guide/node/). Set a route and a selector visible after it loads. To check an interaction, provide a click selector and a selector that should appear afterward.
4. Approve the run. KAVACH polls GitHub and shows separate baseline and upgrade build and Chromium smoke results, with a link to the logs.

For an npm workspace trial, scan the monorepo's root `package-lock.json` and use its directory as the project folder. Enter a declared workspace path, relative to that directory, and choose one of its direct dependencies. The hosted runner installs from the root and runs the workspace's checks. Hosted advisory comparisons cover the entire root lockfile, including other workspaces. Local Docker supports the same workspace selection and uses public npm dependencies, with project scripts running after network disconnection. From the CLI, append `--workspace=packages/web` to a `trial:project -- run` command.

With the updated workflow, **Additional required checks** can require the project's `test`, `typecheck`, or `lint` scripts and a GET against a path on the loopback server. The API assertion requires HTTP 2xx and can match short response text. KAVACH runs the same approved checks before and after, and reports a missing required result as inconclusive. Use an endpoint that works with disposable data and needs no credentials. Workflow logs include the npm dependency-tree check for invalid or missing dependencies, including peers.

The advisory card flags resolved package changes outside the upgraded dependency tree for review. Starting from **Find parent upgrades** also records whether the selected transitive advisory cleared across the verified lockfiles. The full dependency diff remains available.

The runner starts from the committed lockfile and modifies dependency files in its checkout. Browser requests stay on the preview server's loopback origin, so choose a page or interaction that works without external services. These checks provide build and browser evidence. The compatibility percentage still uses project test trials and recorded outcomes.

In a saved npm project's upgrade trial, open **What would change this verdict?** and select **Edit suggested project check**. Name the workflow and enter its page, the selector for its visible state, and optionally a click and the element expected afterward. Review the repository, ref, and upgrade, then approve **Run approved check before and after**. The GitHub Actions matrix runs the same approved check for each version and the dashboard shows both results and the updated verdict. Use the current `kavach-frontend.yml` to distinguish a confirmed post-upgrade behavior failure from browser setup failures. The check must work on the preview server without external services or real credentials.

Run baseline and upgrade tests with explicit consent in a Linux Docker environment:

    npm run trial:project -- run <directory> <package> <version> --allow-container --run-project-tests

Each phase installs its lockfile with lifecycle scripts disabled, disconnects networking, copies the bounded JS/TS/JSON source snapshot, and invokes the declared npm test script with pre/post hooks disabled. Include required test assets within the supported snapshot formats. Dotfiles, symlinks, dependency and build directories are excluded. Projects requiring databases, other file types or external services need independent verification. Check named command results in the trial report.

The CLI and dashboard show the fraction of the two planned test runs that passed. After actually using an upgraded project, record the observed outcome once:

    npm run trial:outcome -- <trial-id> intact
    npm run trial:outcome -- <trial-id> regression

To review the latest saved CLI project test trial, select **View saved CLI trial** on the dashboard home.

Choose one outcome. A later successful trial estimates compatibility from the share marked intact among at least three distinct earlier version transitions at the same project path, for the same package, source and target major versions, and test command. Repeat reports for a transition count once, with any regression taking precedence. The current transition is excluded. This historical rate depends on maintainer observations and test coverage. Counts appear from the first recorded outcome. Three through nine outcomes display an early success rate.

Additional import proposals support minimatch majors up to 5 moving to 9, 10, or 11, lru-cache 6 or 7 moving to 9, 10, or 11, and [mkdirp](https://github.com/isaacs/node-mkdirp) 1 moving to 3. They rewrite simple default value imports to named imports while preserving local names. A project trial checks the proposed source in the upgrade container and keeps the source checkout untouched. Review the diff and any call signatures or runtime behavior outside the selected check.

### Check a deployed route before and after an upgrade

For existing pnpm, Bun, uv, Poetry, or standard Python deployments, compare matching baseline and candidate lockfiles and the same HTTP route:

```sh
npm run --silent trial:paired -- before/pnpm-lock.yaml after/pnpm-lock.yaml example-package 2.0.0 https://baseline.example/health https://candidate.example/health "Service ready"
```

The JSON includes the locked versions, lockfile fingerprints, advisory changes, and both HTTP outcomes. The command reads files and queries advisories. It relies on you to supply each deployment’s matching lockfile and covers only the named route. Exit codes are 0 for checks passed, 1 for a regression or advisories requiring review, and 2 for inconclusive evidence or invalid input.

Run `npm run --silent demo:paired -- bun` or `npm run --silent demo:paired -- python` to exercise the paired workflow against bundled fixtures. The command needs Bun or Python with pip on `PATH` and access to the package registry and advisory provider. It prepares two pinned installs, starts both loopback services, and prints the comparison as JSON. It stops the services and removes the temporary fixtures after the run.

The glob 8 or 9 to 10 migration proposal rewrites a default import to the named `glob` export. Review the diff and verify calling conventions and behavior in the project trial.

Run this command against two deployments you maintain. Use the same unauthenticated route and response text in both deployments.

```sh
npm run --silent verify:deployment -- https://baseline.example/health https://candidate.example/health "Service ready" --save
```

Add `--forbid "Unable to load"` to catch a known error message even when the endpoint returns HTTP 200 and includes the expected text.

The command prints each HTTP status, whether the text matched, and the verdict in JSON. With `--save`, it also replaces the latest local deployment report at `reports/deployment-smoke.json`. Open **Deployment smoke evidence** in the dashboard to see both sides. The command allows HTTPS and loopback HTTP, makes one GET per deployment, and does not follow redirects. Exit codes are 0 for both checks passing, 1 for a failed candidate check after a passing baseline, and 2 for an inconclusive check or invalid input. This evidence covers only the specified route. It does not verify the installed dependency version or advisory clearance.

To publish a completed trial as a draft PR, use a GitHub token in GH_TOKEN with repository contents and pull-request write access. Public repository review also works anonymously. Run from the KAVACH workspace:

    npm run draft:pr -- review <trial-id> <owner/repo> <base-branch>
    npm run draft:pr -- publish <trial-id> <owner/repo> <base-branch> <review-digest>

Review displays before/after contents for every proposed file and binds the digest to the destination, base commit and proposed content. Publication checks the original files against GitHub, creates a dedicated branch, and opens a draft PR. Reruns recognize a matching branch or existing PR. A changed base or proposal requires a fresh review.

## Dependency guidance and trial evidence

In **Detailed** npm findings, KAVACH labels direct and transitive dependencies and shows one resolved chain per traced direct parent. Rescan older reports to populate their chains. Use **Find parent upgrades** to query the public npm Registry by parent package name for stable candidates. On supported scans, **Use in upgrade trial** fills the editable dependency and version fields for Docker and GitHub Actions. Run the trial and rescan the resulting lockfile to verify whether the advisory cleared. When an advisory names multiple fix versions for a direct dependency, KAVACH shows the advisory IDs attached to each candidate.

Refresh the trial result after rerunning it on GitHub. **GitHub Actions attempt history** shows earlier results and attempt-specific logs. When both installed lockfile artifacts are verified, the report links to their dependency diff on the same local KAVACH dashboard.

Open **Compare candidates** from a saved npm scan after testing multiple target versions of the same dependency. Choose two or three versions to see the latest completed trial for each, including checks, verified advisory changes, dependency changes, and links to saved reports. GitHub Actions trial results are available after the dashboard retrieves and saves them. Candidates without an advisory comparison show clearance as unverified.

On the trial panel, **First failed step** identifies a recorded setup failure, baseline failure, or post-upgrade check failure. KAVACH calls it a regression when the corresponding baseline verification supports that verdict. **Download upgrade decision (Markdown)** includes the verdict, named checks, available advisory changes, and the resolved dependency diff when captured. The file can be read away from the original dashboard.

Upload a [Ruby Bundler lockfile](https://guides.rubygems.org/glossary/), `Gemfile.lock` or `gems.locked`, or pass its path to `npm run scan:file --`. KAVACH checks exact versions from the public RubyGems source via OSV. Git, path and alternate registry sources produce an incomplete report. Scanning reads the lockfile without invoking Bundler or Ruby.

Use `--run-project-lint` or **Run lint check** to compare a declared lint script in the Docker trial. Use a configuration supported by the project snapshot, such as `eslint.config.mjs`. The migration rules propose named imports for supported standalone default imports when upgrading rimraf 4 → 5 or 6 and glob 9 → 10. [rimraf](https://github.com/isaacs/rimraf) · [glob changelog](https://github.com/isaacs/node-glob/blob/main/changelog.md#1000)

## Scheduled and optional hosted automation

KAVACH's GitHub CI repeats the bundled trial suite weekly. Use the [GitLab job template](ci/gitlab-upgrade.yml) in a trusted project to run an opt-in trial on a Linux shell runner tagged `kavach-docker` with Node 24, npm, Git and Linux Docker. Set `KAVACH_COMMIT` to the reviewed KAVACH SHA, `KAVACH_PACKAGE` and `KAVACH_VERSION` to the proposed upgrade, and choose `KAVACH_CHECK` as `test`, `build`, `typecheck`, or `lint`. GitLab retains the trial report and diff as maintainer-access artifacts.

For a KAVACH upgrade PR on GitHub, review the PR and commit first. The commands use authenticated GitHub CLI access.

    npm run proposal:action -- review <owner/repo> <pr-number>
    npm run proposal:action -- auto-merge <owner/repo> <pr-number> <reviewed-head-commit>
    npm run proposal:action -- rollback <owner/repo> <pr-number> <reviewed-merge-commit>

Auto-merge requires an open, ready-for-review KAVACH PR and the matching head commit. GitHub applies the repository's merge rules and may merge immediately when its requirements are already satisfied. For a merged upgrade, rollback opens a draft revert PR for review and testing.

KAVACH is available under the [MIT License](LICENSE).
