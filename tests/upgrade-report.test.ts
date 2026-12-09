import { expect, it } from "vitest";
import { formatUpgradeReport } from "../src/core/upgrade-report";

const report = {
  project: "owner/project",
  dependency: "vite",
  from: "5.4.21",
  to: "6.4.4",
  verdict: { tone: "inconclusive" as const, title: "Inconclusive", reason: "Security findings need review.", coverage: "Build and landing-page check." },
  checks: [{ phase: "After upgrade", name: "Build frontend", result: "Passed" }],
};

it("exports the recorded verdict, exact versions, verification and advisory evidence", () => {
  const markdown = formatUpgradeReport({
    ...report,
    commit: "a".repeat(40),
    runUrl: "https://github.com/owner/project/actions/runs/123",
    advisories: { status: "complete", source: "OSV.dev", cleared: [], remaining: [],
      introduced: [{name:"vite",id:"GHSA-new",before:[],after:["6.4.4"]}] },
  });
  expect(markdown).toContain("5.4.21 → 6.4.4");
  expect(markdown).toContain("**Inconclusive**");
  expect(markdown).toContain("| After upgrade | Build frontend | Passed |");
  expect(markdown).toContain("### Newly matched (1)");
  expect(markdown).toContain("GHSA-new");
  expect(markdown).toContain("https://github.com/owner/project/actions/runs/123");
});

it("marks unavailable evidence as unverified and escapes Markdown supplied by project data", () => {
  const markdown = formatUpgradeReport({
    ...report, project: "Project\n# injected <tag>", from: undefined,
    checks: [{phase:"Before upgrade", name:"Build | frontend", result:"Not run"}],
    runUrl: "https://other.example/actions/runs/123",
  });
  expect(markdown).toContain("Advisory clearance is unverified.");
  expect(markdown).toContain("Baseline version unavailable");
  expect(markdown).toContain("Build \\| frontend");
  expect(markdown).not.toContain("\n# injected");
  expect(markdown).not.toContain("<tag>");
  expect(markdown).not.toContain("other.example");
});
