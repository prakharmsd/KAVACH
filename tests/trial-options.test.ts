import { describe, expect, it } from "vitest";
import { parseTrialOptions, resolveFixtureTrialRequest, targetCoversAdvisoryFixes } from "../src/core/trial-options";

const fixturePackages = [
  { name: "lodash", version: "4.17.20", path: "node_modules/lodash" },
  { name: "safe-dep", version: "1.2.3", path: "node_modules/safe-dep" },
];

describe("controlled fixture trial options", () => {
  it("keeps the existing lodash trial as the default", () => {
    expect(resolveFixtureTrialRequest({ lodash: "^4.17.20" }, fixturePackages, {})).toEqual({
      packageName: "lodash", from: "4.17.20", to: "4.18.1",
    });
  });

  it("accepts an explicitly selected direct fixture dependency and exact version", () => {
    expect(resolveFixtureTrialRequest(
      { "safe-dep": "^1.2.0" }, fixturePackages,
      { packageName: "safe-dep", targetVersion: "1.3.0" },
    )).toEqual({ packageName: "safe-dep", from: "1.2.3", to: "1.3.0" });
  });

  it("rejects dependencies outside the controlled fixture and invalid or unchanged versions", () => {
    expect(() => resolveFixtureTrialRequest({}, fixturePackages, { packageName: "left-pad", targetVersion: "1.3.0" })).toThrow(/direct dependency in the controlled fixture/);
    expect(() => resolveFixtureTrialRequest({ lodash: "^4.17.20" }, fixturePackages, { targetVersion: "latest" })).toThrow(/exact semantic target version/);
    expect(() => resolveFixtureTrialRequest({ lodash: "^4.17.20" }, fixturePackages, { targetVersion: "4.17.20" })).toThrow(/already installed/);
    expect(() => resolveFixtureTrialRequest({ lodash: "^4.17.20" }, fixturePackages, { targetVersion: "4.17.18" })).toThrow(/must be newer than/);
  });

  it("parses only package and version options, never a repository path or command", () => {
    expect(parseTrialOptions(["--package", "lodash", "--version", "4.18.1"])).toEqual({ packageName: "lodash", targetVersion: "4.18.1" });
    expect(() => parseTrialOptions(["--repo", "C:\\projects\\anything"])).toThrow(/unsupported option/i);
  });

  it("requires a selected target to meet the advisory's fixed version", () => {
    const advisory = {
      id: "GHSA-demo",
      affected: [{ package: { ecosystem: "npm", name: "lodash" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }],
    };
    expect(targetCoversAdvisoryFixes([advisory], "lodash", "4.17.20", "4.18.1")).toBe(true);
    expect(targetCoversAdvisoryFixes([advisory], "lodash", "4.17.20", "4.17.20")).toBe(false);
    expect(targetCoversAdvisoryFixes([{ id: "GHSA-no-fix" }], "lodash", "4.17.20", "4.18.1")).toBe(false);
  });
});
