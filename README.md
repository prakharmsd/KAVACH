# Kavach-PR

Kavach-PR explores a safer way to review npm security upgrades: scan a lockfile, inspect known advisories, verify a controlled upgrade, and present the diff and check evidence in a local dashboard.

## Status
Early scaffold. The scanner, upgrade trial, and dashboard are under active development; do not treat this repository as a finished security product.

## MVP scope
- npm lockfile v2/v3 scanning with OSV.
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

The scanner sends npm package names and versions from the selected lockfile to OSV.dev. The generated `reports/audit-report.json` stays local and is ignored by Git. Start the dashboard after a scan to review the latest report.

`npm run trial` runs one fixed lodash upgrade against a fresh copy of the bundled demo fixture. It creates a temporary Git worktree, installs with lifecycle scripts disabled, checks the baseline, updates to lodash 4.18.1, runs the fixture test, and compares OSV findings. It does not accept a target-project path or merge changes. The trial record (`reports/trial-report.json`) is saved before worktree cleanup and includes command results, a dependency diff, and a review summary for the dashboard. Network failures are shown as incomplete; passing tests are not a guarantee of correctness or security.

## Evidence
The eight lifecycle artifacts are being built under `docs/evidence/`. Current validation and scope notes are in `01-understand.md` and `02-plan.md`.
