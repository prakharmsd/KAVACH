import { expect, it } from "vitest";
import { compareCandidateGroups, ciCandidate, dockerCandidate, smallestVerifiedUpgrade, firstRecordedRegression } from "../src/core/candidate-comparison";
import type { CiRun, CiStatus } from "../src/core/ci-upgrade";
import type { CiAdvisoryEvidence } from "../src/core/ci-advisory-evidence";

const commit = "a".repeat(40);
const names = ["Verify scanned lockfile", "Install dependencies", "Build frontend", "Browser smoke check"];
const status: CiStatus = { status: "completed", conclusion: "success", runAttempt: 2, commit,
  checks: ["baseline", "upgrade"].flatMap(phase => names.map(check => ({ phase, check, result: "success" }))) };
const run = { id: 7, repo: "owner/project", ref: "main", name: "tool", to: "2.1.0", project: ".", page: "/", ready: "main", click: "", expected: "", recordedAt: 1 } satisfies CiRun & { recordedAt: number };
const advisory: CiAdvisoryEvidence = { runId: 7, attempt: 2, commit, status: "complete", from: "1.0.0", to: "2.1.0",
  cleared: [{ name: "tool", id: "GHSA-sample", before: ["1.0.0"], after: [] }], remaining: [], introduced: [] };

it("ranks only comparable candidates with verified clearance and dependency diffs", () => {
  const candidate = { ...ciCandidate(run, status, advisory, "scan")!, dependencyChanges: ["~ tool", "+ extra"] };
  const smaller = { ...candidate, target: "2.2.0", resolved: "2.2.0", dependencyChanges: ["~ tool"] };
  expect(smallestVerifiedUpgrade([candidate, smaller])).toBe(smaller);
  expect(smallestVerifiedUpgrade([candidate, { ...smaller, advisory: undefined }])).toBe(candidate);
  expect(smallestVerifiedUpgrade([candidate, { ...smaller, contextKey: "different" }])).toBeUndefined();
});

it("pairs the named passing baseline and failed upgrade check only for a confirmed regression", () => {
  const checks = [{ phase: "Before", name: "Open list", result: "Passed" }, { phase: "After", name: "Open list", result: "Failed" }] as const;
  expect(firstRecordedRegression({ tone: "regression", title: "Regression", reason: "Failed", firstFailure: { category: "Post-upgrade regression", step: "Open list" } }, checks))
    .toMatchObject({ before: { result: "Passed" }, after: { result: "Failed" } });
  expect(firstRecordedRegression({ tone: "inconclusive", title: "Inconclusive", reason: "Unavailable" }, checks)).toBeUndefined();
});

it("labels CI candidates using advisory evidence from the exact run, attempt, and commit", () => {
  const result = ciCandidate(run, status, advisory, "scan");
  expect(result).toMatchObject({ verdict: { tone: "ready" }, resolved: "2.1.0", advisory: { status: "complete" } });
  const stale = ciCandidate(run, status, { ...advisory, commit: "b".repeat(40) }, "scan");
  expect(stale).toMatchObject({ verdict: { tone: "inconclusive" } });
  expect(stale?.advisory).toBeUndefined();
  expect(ciCandidate(run, { ...status, status: "in_progress" }, advisory, "scan")).toBeNull();
  expect(ciCandidate(run, status, { ...advisory, remaining: advisory.cleared }, "scan")?.verdict.tone).toBe("inconclusive");
});

it("groups distinct targets by dependency and keeps a recorded regression as evidence", () => {
  const docker = dockerCandidate("id", 3, { project: "sample", name: "tool", from: "1.0.0", to: "2.0.0", status: "incomplete", error: "", changes: ["package-lock.json"],
    compatibility: { count: 0, intact: 0, percent: null }, testChecks: { passed: 1, planned: 2 },
    checks: [{ name: "baseline npm test", exit: 0, diagnostic: "" }, { name: "upgrade npm test", exit: 1, diagnostic: "" }] });
  const ci = ciCandidate(run, status, advisory, "scan")!;
  expect(docker?.verdict.tone).toBe("regression");
  expect(compareCandidateGroups([ci, { ...ci, key: "older", recordedAt: 0 }, docker!, { ...ci, name: "other" }])
    .map(group => [group.name, group.candidates.map(candidate => candidate.target)])).toEqual([["tool", ["2.0.0", "2.1.0"]]]);
});

it("ranks local candidates only when the sign-in checks and exact installed advisory comparison support it", () => {
  const trial = { project: "frontend", name: "tool", from: "1.0.0", to: "2.1.0", status: "project-builds-passed",
    checkScript: "build" as const, error: "", changes: ["package-lock.json"],
    compatibility: { count: 0, intact: 0, percent: null }, testChecks: { passed: 2, planned: 2 },
    checks: [{ name: "baseline npm run build", exit: 0, diagnostic: "" }, { name: "upgrade npm run build", exit: 0, diagnostic: "" }] };
  const checks = (["Before", "After"] as const).map(phase => ({ name: "Sign in", phase, result: "Passed" }));
  const evidence = { resolved: trial.to, comparison: advisory, checks, contextKey: "same-source-and-baseline" };
  const ready = { ...dockerCandidate("first", 1, trial, evidence)!, dependencyChanges: ["~ tool"] };
  const introduced = { ...dockerCandidate("second", 2, { ...trial, to: "2.0.0" },
    { ...evidence, resolved: "2.0.0", comparison: { ...advisory, introduced: advisory.cleared } })!, dependencyChanges: ["~ tool"] };
  expect(ready.checks).toEqual(expect.arrayContaining(checks));
  expect(smallestVerifiedUpgrade([ready, introduced])).toBe(ready);
  expect(dockerCandidate("other", 3, trial, { ...evidence, resolved: "2.0.0" })?.verdict.tone).toBe("inconclusive");
});
