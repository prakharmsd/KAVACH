# 04 — Test

## Test strategy
- Unit-test lockfile parsing, OSV request/response handling, pagination, advisory hydration, report status, and scan failure states.
- Keep live OSV calls out of unit tests by injecting a fetch implementation.
- Run the demo fixture tests separately from the root suite.
- Treat live API smoke tests as evidence of current integration only; they are not deterministic unit tests.

## Recorded runs — 2026-12-04
- Initial red run: 6 passed, 1 failed; expected lockfile order was not preserved. The implementation was corrected to retain source order.
- `npm test`: 18 passed across 5 files, including isolated worktree lifecycle checks.
- `npm run typecheck`: passed.
- `npm test --prefix fixtures/vulnerable-demo-app`: 1 passed.
- `npm run build`: passed with Next.js 16.5.0.
- `npm run trial`: passed end-to-end on the controlled fixture; baseline OSV findings changed to clean after lodash 4.18.1, and both named fixture test runs passed.
- `npm run scan -- fixtures/vulnerable-demo-app`: live OSV smoke test found 1 vulnerable package and wrote a local report. The result is recorded in `docs/evidence/03-build.md`; the report itself is ignored by Git.

## Remaining coverage
Add tests for malformed JSON, missing lockfiles, oversized input, advisory-detail HTTP errors, and isolated upgrade success/failure/cleanup before calling the MVP complete.
