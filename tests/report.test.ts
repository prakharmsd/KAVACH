import { describe, expect, it } from "vitest";
import { buildAuditReport, buildIncompleteReport, fixedVersionsFor } from "../src/core/report";

describe("audit reports", () => {
  it("distinguishes clean scans from scans with findings", () => {
    const clean = buildAuditReport("fixture", [
      { package: { name: "safe", version: "1.0.0", path: "node_modules/safe" }, vulnerabilities: [] },
    ], "2026-12-04T00:00:00.000Z");
    const findings = buildAuditReport("fixture", [
      {
        package: { name: "unsafe", version: "1.0.0", path: "node_modules/unsafe" },
        vulnerabilities: [{ id: "GHSA-demo", affected: [{ ranges: [{ events: [{ introduced: "0", fixed: "1.0.1" }] }] }] }],
      },
    ], "2026-12-04T00:00:00.000Z");

    expect(clean).toMatchObject({ status: "clean", packagesScanned: 1, vulnerablePackages: 0 });
    expect(findings).toMatchObject({ status: "findings", packagesScanned: 1, vulnerablePackages: 1 });
  });

  it("preserves incomplete status and failure reason", () => {
    expect(buildIncompleteReport("fixture", 4, "OSV timeout")).toMatchObject({
      status: "incomplete",
      packagesScanned: 4,
      error: "OSV timeout",
    });
  });

  it("extracts fixed versions from OSV affected ranges", () => {
    expect(fixedVersionsFor({
      id: "GHSA-demo",
      affected: [
        { package: { name: "demo", ecosystem: "npm" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "2.0.1" }] }] },
        { package: { name: "demo", ecosystem: "npm" }, ranges: [{ events: [{ fixed: "2.0.1" }, { fixed: "2.1.0" }] }] },
        { package: { name: "demo.rb", ecosystem: "RubyGems" }, ranges: [{ events: [{ fixed: "99.0.0" }] }] },
    ],
    }, "demo")).toEqual(["2.0.1", "2.1.0"]);
  });

  it("keeps PyPI fixed-version data scoped to the PyPI advisory", () => {
    const report = buildAuditReport("python-service", [{
      package: { name: "demo", version: "1.0.0", path: "requirements.txt:1", ecosystem: "PyPI" },
      vulnerabilities: [{ id: "PYSEC-demo", affected: [
        { package: { name: "demo", ecosystem: "PyPI" }, ranges: [{ events: [{ fixed: "1.0.1" }] }] },
        { package: { name: "demo", ecosystem: "npm" }, ranges: [{ events: [{ fixed: "9.9.9" }] }] },
      ] }],
    }]);
    expect(report.ecosystem).toBe("PyPI");
    expect(fixedVersionsFor(report.findings[0].vulnerabilities[0], "demo", "1.0.0", "PyPI")).toEqual(["1.0.1"]);
  });
});
