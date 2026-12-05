import { describe, expect, it } from "vitest";
import { buildRemediationDraft } from "../src/core/remediation-draft";
import type { AuditReport } from "../src/core/types";

function findingsReport(overrides: Partial<AuditReport> = {}): AuditReport {
  return {
    schemaVersion: 1,
    generatedAt: "2026-12-05T12:00:00.000Z",
    target: { name: "inventory-service" },
    ecosystem: "npm",
    dataSource: "OSV.dev",
    status: "findings",
    packagesScanned: 4,
    vulnerablePackages: 1,
    findings: [{
      package: { name: "lodash", version: "4.17.20", path: "node_modules/lodash" },
      vulnerabilities: [{
        id: "GHSA-demo",
        summary: "Prototype pollution",
        references: [{ type: "WEB", url: "https://example.test/advisory" }],
        affected: [{ package: { ecosystem: "npm", name: "lodash" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }],
      }],
    }],
    ...overrides,
  };
}

describe("remediation draft", () => {
  it("builds an advisory-backed PR draft without claiming files or checks changed", () => {
    const draft = buildRemediationDraft(findingsReport());
    expect(draft).not.toBeNull();
    expect(draft?.title).toContain("inventory-service");
    expect(draft?.markdown).toContain("lodash");
    expect(draft?.markdown).toContain("4.17.20");
    expect(draft?.markdown).toContain("4.17.21");
    expect(draft?.markdown).toContain("GHSA-demo");
    expect(draft?.markdown).toContain("No project files were changed");
    expect(draft?.markdown).toContain("No project checks were run");
  });

  it("does not generate a PR draft from clean or incomplete scans", () => {
    expect(buildRemediationDraft(findingsReport({ status: "clean", findings: [], vulnerablePackages: 0 }))).toBeNull();
    expect(buildRemediationDraft(findingsReport({ status: "incomplete" }))).toBeNull();
  });

  it("escapes advisory values that could break the Markdown table", () => {
    const report = findingsReport({
      findings: [{
        package: { name: "demo|name", version: "1.0.0", path: "requirements.txt:1" },
        vulnerabilities: [{ id: "PYSEC-1", summary: "line one\nline two", affected: [{ package: { ecosystem: "PyPI", name: "demo|name" }, ranges: [{ events: [{ fixed: "1.0.1" }] }] }] }],
      }],
      ecosystem: "PyPI",
    });
    const draft = buildRemediationDraft(report);
    expect(draft?.markdown).toContain("demo\\|name");
    expect(draft?.markdown).toContain("line one line two");
  });
});
