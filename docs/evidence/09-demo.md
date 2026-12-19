# Three-minute KAVACH walkthrough

## Before recording
- Start from a clean checkout with `npm ci` and `npm run dev`.
- Use the bundled `fixtures/vulnerable-demo-app/package-lock.json` or another disposable sample; do not show personal project labels, lockfiles, or local scan history.
- If the local advisory cache is empty, use **Update local database** with the demo fixture while online, then run the scan.
- Keep the dashboard at `http://127.0.0.1:3000`. Do not imply that the demo fixture trial runs on the scanned user project.

## Talk track

### 0:00–0:25 — The problem
“Security upgrades can introduce compatibility risk. KAVACH helps a maintainer inspect the exact locked versions and review the evidence before changing dependencies.”

### 0:25–0:55 — Scan a project lockfile
Select the demo fixture's `package-lock.json`, enter a short label, and run **Scan project**. Explain that the file is processed locally and that only package names and versions are sent to OSV.dev or, if OSV fails, npm Registry.

### 0:55–1:20 — Read the report and Guide
Show the scan status and package counts. Open **Guide → What should I do next?**, choose the matching result, and show how the Simple and Technical explanations lead to the next action.

### 1:20–2:20 — Compare two upgrades
Open **Bundled demos → Pick an upgrade → Offline replay**. Select minimatch 3.1.5 and reveal the check and verdict. Show the recorded before-and-after project list and advisory clearance. Repeat with 11.0.12. Point out that the project-list check regressed even though the advisories cleared. Identify both examples as bundled recordings.

### 2:20–2:45 — Open and export evidence
Open a prepared disposable trial in **History → All saved results**, then show **Download report**. Point out the named checks, advisory comparison, and diff when available. Explain that the saved results are local.

### 2:45–3:00 — Codex and the release
Show the release and the evidence pack. Explain that Codex helped implement the dashboard, add regression tests, diagnose failed trials, and document the checks. Close by reminding viewers to review the coverage and any remaining findings before merging.

## Capture checklist
- A clean-checkout dashboard screenshot is captured at [`kavach-clean-checkout-report.png`](kavach-clean-checkout-report.png) and visually reviewed. Record the walkthrough at 1080p or higher with browser zoom set so the scan form, report, and footer are readable.
- Keep the demo on a fresh checkout or use a disposable project label; never expose personal scan history.
- Show the report and trial sections in separate shots if the viewport cannot make both readable.
- Save the final recording and any screenshots under `docs/evidence/` only after visually reviewing them for private project names or paths.

## Original capture — 2026-12-05
- Screenshot complete. The image shows the disposable `kavach-demo-live-access` scan, its findings state, and the successful controlled fixture trial; it contains no personal target paths.
- The initial session produced a still capture. The finished walkthrough is linked below.

## Recorded walkthrough

[Watch the three-minute MP4](KAVACH-Walkthrough.mp4). The narrated video opens with the upgrade decision, then follows the pointer through the dashboard, the two recorded candidates, and the downloaded sample report. Callouts highlight advisory clearance and the project-list regression. It closes with the real Land Acquisition verification and the Codex evidence.

- 0:00 — What KAVACH helps maintainers decide
- 0:20 — Choose a dependency file
- 0:43 — Open the bundled candidate comparison
- 1:03 — Review the passing candidate
- 1:27 — See the project-list regression
- 1:53 — Inspect the downloaded report
- 2:13 — Review the Land Acquisition hosted checks
- 2:38 — Find the release and Codex evidence
