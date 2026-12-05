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

### 0:55–1:35 — Read the report
Show the explicit scan state and package counts. Switch through **Simple**, **Detailed**, and **Technical**. In Detailed, point out installed and affected versions, the advisory's fix information, next steps, and upstream links. Explain that `clean` means no advisory matched the available snapshot, not a security guarantee.

### 1:35–2:00 — Local data and history
Point out the local database refresh control and cache timestamp. Open a previous scan from local history to show that reports are retained. Explain that offline results are used only when the local cache covers every package/version; otherwise the scan stays incomplete.

### 2:00–2:40 — Controlled upgrade evidence
Show the recorded fixture trial: baseline finding, exact lodash change, named checks, resulting scan state, dependency diff, and PR summary. State clearly that this trial is restricted to KAVACH's bundled fixture and does not alter an uploaded project.

### 2:40–3:00 — Boundaries and close
“KAVACH provides review evidence, not a promise that a change is safe. Arbitrary-project repair, broad code refactoring, ecosystems beyond npm, PyPI, and crates.io, and automatic pull requests are future scope. Characterization-test ideas are drafts for the controlled fixture only.” End on the dashboard profile preview and GitHub repository.

## Capture checklist
- A clean-checkout dashboard screenshot is captured at [`kavach-clean-checkout-report.png`](kavach-clean-checkout-report.png) and visually reviewed. Record the walkthrough at 1080p or higher with browser zoom set so the scan form, report, and footer are readable.
- Keep the demo on a fresh checkout or use a disposable project label; never expose personal scan history.
- Show the report and trial sections in separate shots if the viewport cannot make both readable.
- Save the final recording and any screenshots under `docs/evidence/` only after visually reviewing them for private project names or paths.

## Capture status — 2026-12-05
- Screenshot complete. The image shows the disposable `kavach-demo-live-access` scan, its findings state, and the successful controlled fixture trial; it contains no personal target paths.
- Video remains pending. Snip & Sketch on this machine only offers still capture, and temporary browser-recorder installation did not complete. Do not claim a recording exists.
