# 06 — Document

## Current documentation
- Root `README.md`: project purpose, current scope, requirements, and first local commands.
- Root `AGENTS.md`: project guardrails and milestone boundaries; Next.js 16 adds its installed-version contributor notes during development.
- `docs/evidence/`: lifecycle records and validation artifacts.
- `09-demo.md`: timed three-minute walkthrough outline for the local dashboard and controlled fixture trial.
- The dashboard's **Export PR draft** action produces a human-review Markdown file only for findings reports; it is not an automated dependency repair or PR publication flow.
- `npm run trial -- --package <name> --version <exact-version>` can select a direct dependency declared in the bundled fixture. The command still uses only that fixture and does not accept a repository path or arbitrary command.

## Remaining work
README documents clean-clone setup, supported npm lockfile formats and limits, explicit scan states, OSV/npm data disclosure, local-cache behavior, and the fixture-only upgrade boundary. A clean-checkout dashboard screenshot is saved at [`kavach-clean-checkout-report.png`](kavach-clean-checkout-report.png). Record the three-minute demo before submission; avoid personal project labels, file paths, and unrelated local history.
