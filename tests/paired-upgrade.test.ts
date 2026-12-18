import { expect, it, vi } from "vitest";
import { verifyPairedUpgrade, lockedVersions } from "../src/core/paired-upgrade.ts";

it("reads the resolved versions for pnpm, Bun and Python", () => {
  expect(lockedVersions("pnpm-lock.yaml", "lockfileVersion: '9.0'\npackages:\n  demo@1.2.3:\n    resolution: {integrity: sha512-test}", "demo")).toEqual(["1.2.3"]);
  expect(lockedVersions("bun.lock", '{"lockfileVersion":2,"packages":{"demo":["demo@1.2.3","",{},"sha512-test"]}}', "demo")).toEqual(["1.2.3"]);
  expect(lockedVersions("uv.lock", 'version=1\n[[package]]\nname="demo_pkg"\nversion="1.2.3"\nsource={registry="https://pypi.org/simple"}', "Demo_Pkg")).toEqual(["1.2.3"]);
});

it("distinguishes a passing route from incomplete advisory evidence", async () => {
  const check = vi.fn<typeof fetch>().mockImplementation(async () => new Response("ready"));
  const previous = { status: "incomplete", findings: [] } as const;
  const lock = (version: string) => `version=1\n[[package]]\nname="demo"\nversion="${version}"\nsource={registry="https://pypi.org/simple"}`;
  const report = await verifyPairedUpgrade({
    fileName: "uv.lock", name: "demo", expectedVersion: "2.0.0",
    baseline: lock("1.0.0"), candidate: lock("2.0.0"),
    baselineUrl: "https://baseline.example/health", candidateUrl: "https://candidate.example/health", marker: "ready",
  }, { request: check, scan: vi.fn().mockResolvedValue(previous) });
  expect(report).toMatchObject({ verdict: "inconclusive", runtime: { verdict: "passed" }, candidateVersions: ["2.0.0"] });
});
