# 04 — Test

## Test strategy
- Unit-test lockfile parsing, OSV request/response handling, pagination, advisory hydration, report status, and scan failure states.
- Keep live OSV calls out of unit tests by injecting a fetch implementation.
- Run the demo fixture tests separately from the root suite.
- Treat live API smoke tests as evidence of current integration only; they are not deterministic unit tests.

## Recorded runs — 2026-12-04
- Initial red run: 6 passed, 1 failed; expected lockfile order was not preserved. The implementation was corrected to retain source order.
- `npm test`: 27 passed across 8 files, including isolated worktree lifecycle, uploaded-lockfile parsing, scan history, and same-origin route handling.
- `npm run typecheck`: passed.
- `npm test --prefix fixtures/vulnerable-demo-app`: 1 passed.
- `npm run build`: passed with Next.js 16.5.0.
- `npm run typecheck`: passed after the dashboard and same-origin upload changes.
- `npm run build`: passed after the dashboard and same-origin upload changes.
- `npm run trial`: passed end-to-end on the controlled fixture; baseline OSV findings changed to clean after lodash 4.18.1, and both named fixture test runs passed.
- `npm run scan -- fixtures/vulnerable-demo-app`: live OSV smoke test found 1 vulnerable package and wrote a local report. The result is recorded in `docs/evidence/03-build.md`; the report itself is ignored by Git.
- Dashboard upload smoke test: the bundled `package-lock.json` was accepted and a report was saved to local history. The OSV request failed in this environment; KAVACH correctly recorded `incomplete` instead of reporting a clean scan.
- Hosted CI: [run 47370138069](https://github.com/prakharmsd/Kavach-PR/actions/runs/47370138069) passed on commit `d9cb799` with 8 test files and 27 tests.

## Follow-up coverage
Add route-level tests for oversized streamed requests and malformed request bodies. Repeat the dashboard smoke test in an environment with OSV access to confirm the full successful-upload path against the live service.
