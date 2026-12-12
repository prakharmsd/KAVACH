import { expect, test } from "vitest";
import { advisoryVerdict, pairedChecks } from "../src/core/unified-verdict.ts";

test("requires the verified installed version and a complete before-and-after comparison", () => {
  const comparison = { status: "complete" as const, cleared: [], remaining: [], introduced: [] };
  expect(advisoryVerdict("2.0.0", undefined, comparison)).toBe("Advisory fix unverified");
  expect(advisoryVerdict("2.0.0", "2.0.1", comparison)).toBe("Installed version differs from target");
  expect(advisoryVerdict("2.0.0", "2.0.0", comparison)).toBe("No baseline advisories to clear");
  const finding = { name: "example", id: "TEST-1", before: ["1.0.0"], after: [] };
  expect(advisoryVerdict("2.0.0", "2.0.0", { ...comparison, cleared: [finding] })).toBe("Advisory cleared");
  expect(advisoryVerdict("2.0.0", "2.0.0", { ...comparison, cleared: [finding], introduced: [finding] })).toBe("Advisories need review");
});

test("distinguishes failed, skipped, and missing results for planned checks", () => {
  const recorded = [
    { name: "Build", before: "Passed", after: "Failed" },
    { name: "Browser", before: "Skipped" },
  ];
  expect(pairedChecks(["Build", "Browser"], recorded, "Not run")).toEqual([
    { name: "Build", before: "Passed", after: "Failed" },
    { name: "Browser", before: "Skipped", after: "Not run" },
  ]);
  expect(pairedChecks(["Browser"], [], "Pending")[0].after).toBe("Pending");
});
