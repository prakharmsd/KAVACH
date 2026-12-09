import { expect, it } from "vitest";
import { npmFindingGuidance, npmParentCandidates, upgradeSuggestions } from "../src/core/upgrade-suggestions";

it("prioritizes a direct dependency with a newer advisory fix and excludes a hoisted transitive package", () => {
  const findings = ["transitive","direct"].map(name => ({
    package: {name, version:"1.0.0", path:"node_modules/" + name},
    vulnerabilities:[{id:"a", affected:[{package:{name, ecosystem:"npm"}, ranges:[{events:[{fixed:"1.2.0"}]}]}]}],
  }));
  expect(upgradeSuggestions(findings, ["other","direct"])).toEqual([{name:"direct",to:"1.2.0"}, {name:"other",to:""}]);
});

it("offers the latest stable same-major and registry-default parent versions without claiming a transitive fix", () => {
  expect(npmParentCandidates("1.1.0", { versions: { "1.1.0": {}, "1.4.0": {}, "1.5.0-beta.1": {}, "2.0.0": {} }, "dist-tags": { latest: "2.0.0" } }))
    .toEqual([{ version: "1.4.0", scope: "same major" }, { version: "2.0.0", scope: "registry latest" }]);
});

it("distinguishes hoisted and nested transitives and traces their direct parents", () => {
  const dependencies = {
    "": { dependencies: { app: "1", other: "1", dep: "2" } },
    "node_modules/app": { version: "1.0.0", dependencies: { middle: "1" } },
    "node_modules/middle": { version: "1.0.0", dependencies: { hoisted: "1" } },
    "node_modules/hoisted": { version: "1.0.0" },
    "node_modules/other": { version: "1.0.0", dependencies: { dep: "1" } },
    "node_modules/dep": { version: "2.0.0" },
    "node_modules/other/node_modules/dep": { version: "1.0.0" },
  };
  const findings = ["node_modules/dep", "node_modules/hoisted", "node_modules/other/node_modules/dep"].map(path => ({
    package: { name: path.split("/").at(-1)!, version: "1.0.0", path }, vulnerabilities: [],
  }));
  expect(npmFindingGuidance({ packages: dependencies }, findings)).toEqual({
    "node_modules/dep": { relationship: "direct", parents: [] },
    "node_modules/hoisted": { relationship: "transitive", parents: ["app"] },
    "node_modules/other/node_modules/dep": { relationship: "transitive", parents: ["other"] },
  });
});
