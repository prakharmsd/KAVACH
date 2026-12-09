import { expect, it } from "vitest";
import { upgradeSuggestions } from "../src/core/upgrade-suggestions";

it("prioritizes a direct dependency with a newer advisory fix and excludes a hoisted transitive package", () => {
  const findings = ["transitive","direct"].map(name => ({
    package: {name, version:"1.0.0", path:"node_modules/" + name},
    vulnerabilities:[{id:"a", affected:[{package:{name, ecosystem:"npm"}, ranges:[{events:[{fixed:"1.2.0"}]}]}]}],
  }));
  expect(upgradeSuggestions(findings, ["other","direct"])).toEqual([{name:"direct",to:"1.2.0"}, {name:"other",to:""}]);
});
