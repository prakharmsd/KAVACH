import { expect, it } from "vitest";
import { formatUpgradeReport, formatUpgradeEvidence } from "../src/core/upgrade-report";
import { dependencyDiff } from "../src/core/dependency-diff";

const report = {
  project: "owner/project",
  dependency: "vite",
  from: "5.4.21",
  to: "6.4.4",
  verdict: { tone: "inconclusive" as const, title: "Inconclusive", reason: "Security findings need review.", coverage: "Build and landing-page check." },
  checks: [{ phase: "After upgrade", name: "Build frontend", result: "Passed" }],
};

it("exports versioned portable evidence without local paths or loopback links", () => {
  const evidence = JSON.parse(formatUpgradeEvidence({ ...report, localEvidence: "C:/private", diffUrl: "http://localhost/api/project-trials/diff",
    lockfiles: { before: "a".repeat(64), after: "b".repeat(64) }, dependencyDiff: "~ vite 5 → 6" }));
  expect(evidence).toMatchObject({ schemaVersion: 1, report: { checks: report.checks, dependencyDiff: "~ vite 5 → 6" } });
  expect(evidence.report.lockfiles.after).toHaveLength(64);
  expect(evidence.report).not.toHaveProperty("localEvidence");
  expect(evidence.report).not.toHaveProperty("diffUrl");
});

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

it("links to the verified dependency diff and reports version and path changes", () => {
  const before = [{ path: "node_modules/tool", name: "tool", version: "1.0.0" }];
  const after = [
    { path: "node_modules/tool", name: "tool", version: "2.0.0" },
    { path: "node_modules/tool/node_modules/dep", name: "dep", version: "1.0.0" },
  ];
  const diff = dependencyDiff(before, after);
  expect(diff).toContain("1.0.0 → 2.0.0");
  expect(diff).toContain("+ dep 1.0.0");
  const diffUrl = "http://127.0.0.1:3000/api/project-trials/diff?scan=123&run=7&attempt=2";
  expect(formatUpgradeReport({ ...report, diffUrl })).toContain(`[Download dependency diff](${diffUrl})`);
  expect(formatUpgradeReport({ ...report, diffUrl: "https://other.example/diff" })).not.toContain("other.example");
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

it("embeds the dependency diff and first failure for an offline reviewer", () => {
  const diff = "~ vite 5.4.21 → 6.4.4 (node_modules/vite)\n```\n## untrusted";
  const markdown = formatUpgradeReport({ ...report, dependencyDiff: diff, verdict: { ...report.verdict,
    firstFailure: { category: "Baseline failure", step: "Build frontend" },
  } });
  expect(markdown).toContain("Baseline failure · Build frontend");
  expect(markdown).toContain("## Dependency diff\n\n````text\n" + diff + "\n````");
  expect(markdown).not.toContain("localhost");
  expect(formatUpgradeReport(report)).toContain("No dependency diff was captured for this trial.");
});
