# 07 — Ship

## v0.3.0 release scope

- Interactive Guide with Simple and Technical views, annotated screenshots, and links from verdicts to the next action.
- Local History with Markdown, Word, PDF, and JSON exports, plus imported GitLab trial evidence.
- Expanded read-only lockfile support, including pnpm, Yarn Berry, Bun text and binary, Poetry, uv, and standard Python lockfiles.
- Paired deployment evidence for pnpm, Bun text, and Python. Live local fixtures passed for all three. The hosted deployment comparison still needs matching hosted baseline and candidate URLs.
- The last product change before release preparation passed hosted validation and the footer credit check. [CI](https://github.com/prakharmsd/KAVACH/actions/runs/50323053324) · [Footer credit](https://github.com/prakharmsd/KAVACH/actions/runs/50323053375)

The release page records the final commit, clean-checkout validation, and public link verification. The walkthrough recording and Google Form remain on hold.

## Submission checkpoint

The offline Go archive, opt-in Docker trial and UUID migration shipped in `1781aab` on `codex/kavach-mvp`. [GitHub Actions](https://github.com/prakharmsd/KAVACH/actions/runs/47648455832) passed, including the Linux Docker dependency trial from lodash 4.17.20 to 4.17.21. The walkthrough recording and submission form remain pending.


## Ship checklist
- The public GitHub repository includes commit history, `AGENTS.md`, and tests. The local release candidate adds the MIT License. **Publishing the release and checking the final release links signed out are pending.**
- Runnable fresh-clone setup instructions. **Verified on Windows from `b443f20`. [Hosted CI](https://github.com/prakharmsd/KAVACH/actions/runs/48356254208) passed on its follow-up `3c986a6`.**
- Dashboard maker credit verified in the rendered browser preview.
- Three-minute walkthrough outline: [`09-demo.md`](09-demo.md). **Prepared; clean-checkout screenshot saved; recording pending.**
- Submission form fields checked against the actual repository, Evidence Pack, and release. **Pending.**

## Clean Windows checkout validation

Commit `c48f0aa` was cloned into a disposable Windows directory with Node 24.20.0, npm 11.19.0, an empty npm cache, and no existing reports. `npm ci`, all 111 tests, type checking, and the production build passed. The production dashboard rendered the caught regression, completed a live read-only npm fixture scan through OSV.dev, and rejected malformed lockfile JSON with HTTP 400. The controlled Lodash 4.17.20 to 4.18.1 upgrade passed. A separate attempt targeting 4.17.21 was rejected because it did not cover all current baseline advisory fixes.

After the approved push, the hosted Linux validation job passed in 37 seconds. It ran the unit tests, type check, dashboard build, fixture tests, bundled regression demo, and opt-in Docker dependency trial. [GitHub Actions run](https://github.com/prakharmsd/KAVACH/actions/runs/48350353120)

## Public checkout validation for b443f20

An unauthenticated public clone of `b443f20` on Windows passed `npm ci` with an empty cache, all 115 tests, type checking, and the production build. The clean dashboard displayed the bundled regression, saved a live OSV fixture scan with findings, and rejected malformed JSON with HTTP 400. Hosted CI passed the existing checks and caught a permission error in the new Docker type-check fixture. [Initial hosted run](https://github.com/prakharmsd/KAVACH/actions/runs/48354669609)

The approved fix in `3c986a6` passed the local test suite, type check, and build. Hosted Linux validation completed successfully in 37 seconds, with 115 tests passing and `2 of 2 planned type checks passed` for the Docker `mkdirp` upgrade. [Successful hosted run](https://github.com/prakharmsd/KAVACH/actions/runs/48356254208)

## Release evidence

- **Live comparison.** Land Acquisition trials compared Vite 6.4.4 and 6.4.6 against Vite 5.4.21 on the same commit using the same build and Administrator sign-in form checks. Both cleared nine advisories and retained one transitive finding. Each changed 31 dependency entries. KAVACH ranked 6.4.6 first because 6.4.4 introduced an advisory. [6.4.4 checks](https://github.com/prakharmsd/Land_Acquisition_Platform/actions/runs/49015209399) · [6.4.6 checks](https://github.com/prakharmsd/Land_Acquisition_Platform/actions/runs/49015212330)
- **Offline replay.** Start the dashboard and open **Bundled examples → Pick an upgrade → Offline replay**. The packaged fixture includes before-and-after screenshots, named checks, and a caught regression.
- **Exports.** Open **History → All saved results**, choose a report, and download PDF, Word, Markdown, or JSON. The automated browser test walks from a saved scan to the comparison, checks the ranking and regression, and downloads the Markdown report using synthetic records.
- **Release checks.** The release tag links to the corresponding hosted validation run. The comparison evidence merged after its hosted CI and Footer Credit check passed. [Comparison evidence PR](https://github.com/prakharmsd/KAVACH/pull/8)

## GitLab Self-Managed verification

Pipeline 1 and job 1 succeeded in the private local `kavach-runner-smoke` project using the KAVACH template from `4a1d22e`. The dedicated GitLab Runner 19.7 Linux shell runner matched the `kavach-docker` tag. KAVACH upgraded the fixture's Lodash dependency from 4.17.20 to 4.17.21. Both dependency installs and both `npm test` checks exited successfully. The downloaded report recorded `project-tests-passed` and 2 of 2 planned checks passed.

GitLab published both files under `kavach-evidence/`. I downloaded them individually and verified that the temporary runner with Docker socket access was removed afterward. The artifacts are stored locally because the pipeline is private.

| Downloaded artifact | SHA-256 |
| --- | --- |
| `report.json` | `1c8718cdf2f4fd5610d94841d41459813b7731ef1c3033bcaa79300ca111e784` |
| `proposal.diff` | `769623a4e5c71f1ed7d256625db99cfe04feb517ada3832bdb005b2b2a7bf995` |

## Judge release v0.3.3

- Open **Try a recorded upgrade** on the dashboard. Pick either bundled candidate, reveal its verdict, and download the sample Markdown report. The replay uses recorded fixture evidence and works without configuring a trial runner.
- [Release and source download](https://github.com/prakharmsd/KAVACH/releases/tag/v0.3.3) · [Dashboard and Guide PR](https://github.com/prakharmsd/KAVACH/pull/33) · [Hosted dashboard validation](https://github.com/prakharmsd/KAVACH/actions/runs/50332767293) · [Real Land Acquisition verification](https://github.com/prakharmsd/Land_Acquisition_Platform/actions/runs/50329606284)
- The independent first-use session is pending. Give the participant only the dashboard and this prompt: “Choose the upgrade you would review for adoption, explain what happened to the other candidate, and save a report you could share.” Record their choice, observed friction, and whether they completed the download without help.
