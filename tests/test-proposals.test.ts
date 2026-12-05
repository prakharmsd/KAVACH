import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildFixtureTestProposals } from "../src/core/test-proposals";

const fixtureSourcePath = path.join(process.cwd(), "fixtures", "vulnerable-demo-app", "index.js");

describe("fixture characterization-test proposals", () => {
  it("drafts reviewable cases from the controlled fixture source syntax", async () => {
    const source = await readFile(fixtureSourcePath, "utf8");
    const report = buildFixtureTestProposals(source);

    expect(report).toMatchObject({
      schemaVersion: 1,
      target: { name: "vulnerable-demo-app", sourceFile: "index.js" },
      functions: [{ name: "summarizeOrder", exported: true }],
      execution: { sourceExecuted: false, generatedTestsExecuted: false, fixtureModified: false },
    });
    expect(report.proposals.map((proposal) => proposal.title)).toEqual(expect.arrayContaining([
      "Preserve the order identifier",
      "Deduplicate and sort labels",
      "Handle missing labels",
      "Round the total to two decimal places",
    ]));
    expect(report.warnings.join(" ")).toContain("review");
  });

  it("rejects malformed fixture syntax without attempting to load or execute it", () => {
    expect(() => buildFixtureTestProposals('module.exports = { run() { require("node:fs").writeFileSync("marker", "bad"); } }; const = ;'))
      .toThrow(/parse/i);
  });

  it("does not produce behavior claims for unrelated source patterns", () => {
    const report = buildFixtureTestProposals("function greet(name) { return `hello ${name}`; } module.exports = { greet };");
    expect(report.functions).toEqual([{ name: "greet", exported: true }]);
    expect(report.proposals).toEqual([]);
  });
});
