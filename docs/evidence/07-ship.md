# 07 — Ship

## Current status
Published as a public repository: https://github.com/prakharmsd/KAVACH. The repository and product are both named KAVACH. The `codex/kavach-mvp` branch includes user-project upload scanning for npm, PyPI, crates.io, and Go, bounded dependency-file parsing, OSV checks, local scan history, and controlled-fixture trial workflow. Latest pushed commit `1f3b8dd` passed hosted CI ([run 47544081656](https://github.com/prakharmsd/KAVACH/actions/runs/47544081656)). The working tree currently contains unpushed local Go cache clarity changes; local validation passed with 73 tests, typecheck, and production build. The clean-clone dashboard upload and fixture trial both completed successfully. The local dashboard preview is at `http://127.0.0.1:3000`.

## Ship checklist
- Public GitHub repository with meaningful commit history, `AGENTS.md`, tests, and no credentials or private target-repository data. **Done.**
- Runnable fresh-clone setup instructions. **Documented and verified from local clone `0fd7c3d`; hosted rerun pending.**
- Dashboard maker credit verified in the rendered browser preview.
- Three-minute walkthrough outline: [`09-demo.md`](09-demo.md). **Prepared; clean-checkout screenshot saved; recording pending.**
- Submission form fields checked against the actual repository, Evidence Pack, and release. **Pending.**
- Latest pushed commit `1f3b8dd` includes Go `go.sum` scanning; hosted CI passed in [run 47544081656](https://github.com/prakharmsd/KAVACH/actions/runs/47544081656). The offline Go cache coverage/status update is local and unpushed. A live sample lookup completed through the user's PowerShell session: one Go module coordinate, zero OSV matches; this does not represent a scan of the user's project.
