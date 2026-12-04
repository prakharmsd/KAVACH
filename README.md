# KAVACH

KAVACH helps developers inspect npm dependency risk and review a controlled upgrade using project-specific evidence. Use the CLI for automation or the local dashboard to select and scan a project's `package-lock.json`.

## Status
Early scaffold. The scanner, upgrade trial, and dashboard are under active development; do not treat this repository as a finished security product.

## MVP scope
- npm lockfile v2/v3 scanning with OSV.dev, the npm Registry advisory fallback, and a local exact-version advisory cache.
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
npm install
npm test
npm run typecheck
npm run scan -- fixtures/vulnerable-demo-app
npm run trial
npm run dev
```

The scanner sends npm package names and versions from the selected lockfile to OSV.dev. If OSV.dev is unavailable, it sends the same package coordinates to the npm Registry bulk advisory service. Successful scans refresh a local exact package/version advisory cache. The dashboard checks the cache on load and automatically refreshes known entries if the last update is at least 24 hours old. When both internet sources fail, the cache is used only if it has records for every package/version in the lockfile; partial coverage remains incomplete. Use **Update local database** on the dashboard to explicitly refresh cache entries for the selected lockfile. The full lockfile stays local. Reports, advisory cache, and scan history stay local and are ignored by Git.

To scan from the dashboard, run `npm run dev`, open `http://127.0.0.1:3000`, enter a project label, and choose that project's `package-lock.json`. The local server validates the npm lockfile version, file size, and package count before querying advisory providers. The lockfile is not sent to either provider; only package names and versions are. Scans are stored locally in `reports/scans/`, with the current report also available as `reports/audit-report.json`.

`npm run trial` runs one fixed lodash upgrade against a fresh copy of the bundled demo fixture. It creates a temporary Git worktree, installs with lifecycle scripts disabled, checks the baseline, updates to lodash 4.18.1, runs the fixture test, and compares OSV findings. Upgrade trials remain fixture-only. The trial record (`reports/trial-report.json`) includes command results, a dependency diff, and a review summary. Network failures are shown as incomplete; passing tests are not a guarantee of correctness or security.

Dashboard uploads are limited to npm `package-lock.json` v2/v3 files up to 8 MiB and 20,000 locked packages. KAVACH processes the file locally and never runs project scripts during a scan. The dashboard keeps the latest 25 scan summaries visible; full reports remain stored locally. History entries show elapsed time and can be deleted individually or cleared together.

## Evidence
The eight lifecycle artifacts are being built under `docs/evidence/`. Current validation and scope notes are in `01-understand.md` and `02-plan.md`.
