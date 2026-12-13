import { expect, it } from "vitest";
import { compareUpgradeAdvisories, transitiveAdvisoryResult, verifiedLockfile } from "../src/core/upgrade-advisories";
import type { AuditReport } from "../src/core/types";
import { createHash } from "node:crypto";

function audit(version: string, ids: string[]): AuditReport {
  return { schemaVersion:1, generatedAt:"2026-12-08T10:00:00.000Z", target:{name:"frontend"}, status:ids.length ? "findings" : "clean",
    dataSource:"OSV.dev", packagesScanned:1, vulnerablePackages:ids.length ? 1 : 0,
    findings:ids.length ? [{package:{name:"vite", version, path:"node_modules/vite"}, vulnerabilities:ids.map(id => ({id}))}] : [] };
}

it("separates cleared, retained and introduced advisories across the resolved versions", () => {
  const comparison = compareUpgradeAdvisories(audit("5.4.21", ["old","both"]), audit("6.4.4", ["both","new"]));
  expect(comparison).toMatchObject({status:"complete",cleared:[{id:"old"}],remaining:[{id:"both",before:["5.4.21"],after:["6.4.4"]}],introduced:[{id:"new"}]});
});

it("does not infer cleared findings from incomplete scans or different advisory providers", () => {
  const baseline = audit("5.4.21", ["old"]);
  const upgraded = audit("6.4.4", []);
  expect(compareUpgradeAdvisories(baseline, { ...upgraded, status:"incomplete" })).toMatchObject({status:"incomplete"});
  expect(compareUpgradeAdvisories(baseline, { ...upgraded, dataSource:"npm Registry" })).toMatchObject({status:"incomplete"});
});

it("requires the selected advisory to be gone at every install location", () => {
  const before = audit("5.4.21", ["selected"]);
  const shifted = audit("5.4.21", ["selected"]);
  shifted.findings[0].package.path = "node_modules/parent/node_modules/vite";
  expect(transitiveAdvisoryResult(before, "node_modules/vite", compareUpgradeAdvisories(before, shifted)).status).toBe("remaining");
  expect(transitiveAdvisoryResult(before, "node_modules/vite", compareUpgradeAdvisories(before, audit("6.4.4", []))).status).toBe("cleared");
  expect(transitiveAdvisoryResult(before, "node_modules/vite", { status: "incomplete", reason: "Offline" }).status).toBe("unverified");
});

it("requires evidence to match the run, the exact lockfile digest and the resolved package version", () => {
  const lock = JSON.stringify({lockfileVersion:3,packages:{"node_modules/vite":{version:"6.4.4"}}});
  const digest = createHash("sha256").update(lock).digest("hex");
  const expected = { runId:"123", attempt:"1", commit:"a".repeat(40), phase:"upgrade" as const, baselineDigest:"b".repeat(64), name:"vite", version:"6.4.4" };
  const metadata = { ...expected, digest };
  expect(verifiedLockfile(metadata, lock, expected)).toBe("6.4.4");
  expect(() => verifiedLockfile({ ...metadata, runId:"124" }, lock, expected)).toThrow(/match/i);
  expect(() => verifiedLockfile(metadata, lock + " ", expected)).toThrow(/fingerprint/i);
  expect(() => verifiedLockfile(metadata, lock, { ...expected, version:"6.4.5" })).toThrow(/match/i);
});

it("binds workspace evidence to the closest installed version rather than the root version", () => {
  const workspace = "packages/web";
  const location = `${workspace}/node_modules/vite`;
  const lock = JSON.stringify({ lockfileVersion: 3, packages: {
    "node_modules/vite": { version: "5.4.21" },
    [location]: { version: "6.4.4" },
  } });
  const expected = { runId: "123", attempt: "1", commit: "a".repeat(40), phase: "upgrade" as const,
    baselineDigest: "b".repeat(64), name: "vite", version: "6.4.4", workspace };
  const metadata = { ...expected, location, digest: createHash("sha256").update(lock).digest("hex") };
  expect(verifiedLockfile(metadata, lock, expected)).toBe("6.4.4");
  expect(() => verifiedLockfile({ ...metadata, location: "node_modules/vite" }, lock, expected)).toThrow(/workspace dependency location/);
});
