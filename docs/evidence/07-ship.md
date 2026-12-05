# 07 — Ship

## Current status
Published as a public repository: https://github.com/prakharmsd/KAVACH. The repository and product are both named KAVACH. The `codex/kavach-mvp` branch contains user-project upload scanning for npm, PyPI, and crates.io, bounded dependency-file parsing, OSV checks, local scan history, and controlled-fixture trial workflow. Local validation on product commit `4fbd538` passed 49 tests, typecheck, and production build; hosted CI for that commit has not been checked. The local dashboard preview is at `http://127.0.0.1:3000`.

## Ship checklist
- Public GitHub repository with meaningful commit history, `AGENTS.md`, tests, and no credentials or private target-repository data. **Done.**
- Runnable fresh-clone setup instructions. **Documented and verified from local clone `0fd7c3d`; hosted rerun pending.**
- Dashboard maker credit verified in the rendered browser preview.
- Three-minute walkthrough outline: [`09-demo.md`](09-demo.md). **Prepared; recording and clean-checkout screenshot pending.**
- Submission form fields checked against the actual repository, Evidence Pack, and release. **Pending.**
- Latest pushed product feature commit `4fbd538` adds Cargo scanning and the maker profile preview. Hosted CI is pending inspection; earlier hosted validation on `b95d1d6` passed: [run 47394966319](https://github.com/prakharmsd/KAVACH/actions/runs/47394966319).
