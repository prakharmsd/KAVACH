import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import CandidateDemoPage from "../app/demo/candidates/page";
import { loadCandidateDemo } from "../src/core/candidate-demo";

vi.mock("../src/core/candidate-demo", async importOriginal => {
  const original = await importOriginal<typeof import("../src/core/candidate-demo")>();
  return { ...original, loadCandidateDemo: vi.fn() };
});

const evidence = {
  dependency: "minimatch",
  recordedAt: "2026-12-11T10:00:00.000Z",
  baseline: { version: "3.1.1", build: "Passed", projectList: "Passed" },
  candidates: [
    { version: "3.1.5", build: "Passed", projectList: "Passed", advisoriesCleared: 3,
      verdict: { tone: "ready", title: "Ready for review", reason: "The project list loaded." } },
    { version: "11.0.12", build: "Passed", projectList: "Failed", advisoriesCleared: 3,
      verdict: { tone: "regression", title: "Regression detected", reason: "The project list returned HTTP 500." } },
  ],
} as const;

async function screen(params: { candidate?: string; reveal?: string }) {
  return renderToStaticMarkup(await CandidateDemoPage({ searchParams: Promise.resolve(params) }));
}

it("lets a judge choose either version before revealing the verdict", async () => {
  vi.mocked(loadCandidateDemo).mockResolvedValue(evidence);
  const start = await screen({});
  expect(start).toContain("candidate=3.1.5");
  expect(start).toContain("candidate=11.0.12");
  expect(start).not.toContain("Regression detected");

  const chosen = await screen({ candidate: "11.0.12" });
  expect(chosen).toContain("Open the signed-in project list");
  expect(chosen).toContain("Reveal check and verdict");
  expect(chosen).not.toContain("Regression detected");
});

it("reveals only the chosen candidate and shows the recorded baseline result", async () => {
  vi.mocked(loadCandidateDemo).mockResolvedValue(evidence);
  const major = await screen({ candidate: "11.0.12", reveal: "1" });
  expect(major).toContain("Regression detected");
  expect(major).toContain("HTTP 500");
  expect(major).toContain("3.1.1");
  expect(major).toContain("Recorded trial");
  expect(major).not.toContain("Ready for review");

  const patch = await screen({ candidate: "3.1.5", reveal: "1" });
  expect(patch).toContain("Ready for review");
  expect(patch).not.toContain("Regression detected");
  expect(await screen({ candidate: "unknown", reveal: "1" })).not.toContain("Regression detected");
});

it("explains how to generate the trial when the saved report is unavailable", async () => {
  vi.mocked(loadCandidateDemo).mockResolvedValue(null);
  expect(await screen({})).toContain("npm run demo:candidates");
});
