# 07 — Ship

## Current status
Published as a public repository: https://github.com/prakharmsd/KAVACH. The repository and product are both named KAVACH. The `codex/kavach-mvp` branch contains user-project upload scanning for npm, PyPI, and crates.io, bounded dependency-file parsing, OSV checks, local scan history, and controlled-fixture trial workflow. Latest pushed commit `b810da0` passed hosted CI ([run 47541984248](https://github.com/prakharmsd/KAVACH/actions/runs/47541984248)); local checks passed with 62 tests, typecheck, and production build. A newer Go `go.sum` extension passes local validation with 68 tests across 17 files but is not yet pushed. The clean-clone dashboard upload and fixture trial both completed successfully. The local dashboard preview is at `http://127.0.0.1:3000`.

## Ship checklist
- Public GitHub repository with meaningful commit history, `AGENTS.md`, tests, and no credentials or private target-repository data. **Done.**
- Runnable fresh-clone setup instructions. **Documented and verified from local clone `0fd7c3d`; hosted rerun pending.**
- Dashboard maker credit verified in the rendered browser preview.
- Three-minute walkthrough outline: [`09-demo.md`](09-demo.md). **Prepared; clean-checkout screenshot saved; recording pending.**
- Submission form fields checked against the actual repository, Evidence Pack, and release. **Pending.**
- Latest pushed commit `b810da0` includes the controlled-trial downgrade guard; hosted CI passed in [run 47541984248](https://github.com/prakharmsd/KAVACH/actions/runs/47541984248). Go `go.sum` scanning is the current unpushed future-scope work.
