import { expect, it } from "vitest";
import { installedDependencyScope, npmFindingGuidance, npmParentCandidates, parentTrialChoice, upgradeSuggestions } from "../src/core/upgrade-suggestions";

it("identifies a hoisted workspace dependency without making it eligible for a root trial", () => {
  const lock = { packages: {
    "": { workspaces: ["packages/*"] },
    "packages/client": { dependencies: { vulnerable: "1.0.0" } },
    "node_modules/client": { link: true, resolved: "packages/client" },
    "node_modules/vulnerable": { version: "1.0.0" },
  } };
  const finding = { package: { name: "vulnerable", path: "node_modules/vulnerable", version: "1.0.0" }, vulnerabilities: [{ id: "DEMO" }] };
  const result = npmFindingGuidance(lock, [finding]);
  expect(result?.[finding.package.path]).toMatchObject({ workspaceDirect: ["packages/client"], parents: [] });
});

it("distinguishes runtime, development-only and optional npm lockfile records", () => {
  const entries = { runtime: {}, dev: { dev: true }, optional: { devOptional: true } };
  const packages = { "": {}, ...Object.fromEntries(Object.entries(entries).map(([name, entry]) => [`node_modules/${name}`, entry])) };
  const findings = Object.keys(entries).map(name => ({
    package: { name, version: "1.0.0", path: `node_modules/${name}` }, vulnerabilities: [{ id: "DEMO" }],
  }));
  expect(Object.values(npmFindingGuidance({ lockfileVersion: 3, packages }, findings) ?? {}).map(item => item.usage))
    .toEqual(["runtime", "development", "optional"]);
});

it("traces nested, hoisted and peer packages while excluding unrelated siblings", () => {
  const lock = { packages: {
    "node_modules/parent": { dependencies: { nested: "1", hoisted: "1" }, peerDependencies: { peer: "1" } },
    "node_modules/parent/node_modules/nested": {},
    "node_modules/hoisted": { dependencies: { parent: "1" } },
    "node_modules/peer": {},
    "node_modules/unrelated": {},
  } };
  expect(installedDependencyScope(lock, "parent")).toEqual(new Set([
    "node_modules/parent", "node_modules/parent/node_modules/nested", "node_modules/hoisted", "node_modules/peer",
  ]));
});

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
    "node_modules/hoisted": { relationship: "transitive", parents: ["app"], chains: [[
      { name: "app", version: "1.0.0" }, { name: "middle", version: "1.0.0" }, { name: "hoisted", version: "1.0.0" },
    ]] },
    "node_modules/other/node_modules/dep": { relationship: "transitive", parents: ["other"], chains: [[
      { name: "other", version: "1.0.0" }, { name: "dep", version: "1.0.0" },
    ]] },
  });
});

it("prefills a newer exact version only for a verified public direct parent of the selected finding", () => {
  const scan = { fileName: "package-lock.json", lockDigest: "a".repeat(64), directPackages: ["@scope/app"],
    report: { npmGuidance: { "node_modules/leaf": { relationship: "transitive" as const, parents: ["@scope/app"], registryParents: { "@scope/app": "1.2.0" } } } } };
  const query = { finding: "node_modules/leaf", parent: "@scope/app", target: "1.3.0" };
  expect(parentTrialChoice(scan, query)).toEqual({ name: "@scope/app", to: "1.3.0", findingPath: query.finding });
  expect(parentTrialChoice(scan, { ...query, target: "1.1.0" })).toBeUndefined();
  expect(parentTrialChoice(scan, { ...query, parent: "other" })).toBeUndefined();
  expect(parentTrialChoice(scan, { ...query, finding: "__proto__" })).toBeUndefined();
  expect(parentTrialChoice({ ...scan, directPackages: [] }, query)).toBeUndefined();
});

it("traces each direct root through a shared scoped dependency and terminates cycles", () => {
  const lock = { packages: {
    "": { dependencies: { alpha: "1", beta: "1" } },
    "node_modules/alpha": { version: "1.0.0", dependencies: { "@scope/middle": "1" } },
    "node_modules/beta": { version: "1.1.0", optionalDependencies: { "@scope/middle": "1" } },
    "node_modules/@scope/middle": { version: "1.3.0", dependencies: { leaf: "2" } },
    "node_modules/leaf": { version: "2.0.0", dependencies: { alpha: "1" } },
  } };
  const location = "node_modules/leaf";
  const result = npmFindingGuidance(lock, [{ package: { name: "leaf", version: "2.0.0", path: location }, vulnerabilities: [] }]);
  expect(result?.[location].chains?.map(chain => chain.map(step => step.name))).toEqual([
    ["alpha", "@scope/middle", "leaf"], ["beta", "@scope/middle", "leaf"],
  ]);
});
