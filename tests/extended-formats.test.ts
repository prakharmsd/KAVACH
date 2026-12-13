import { it, expect } from "vitest";
import { parseNuget } from "../src/core/nuget-lock";
import { migrateLodash } from "../src/core/lodash-migration";
import { parseGemfileLock } from "../src/core/gemfile-lock";
import { parseDenoLock } from "../src/core/deno-lock";
import { parseYarnClassicLock } from "../src/core/yarn-classic-lock";
import { parseGradleLock } from "../src/core/gradle-lock";

it("deduplicates Gradle Maven coordinates and flags changing or unsupported records", () => {
  const lock = "# Gradle dependency locking\nexample:lib:2.4.1=runtimeClasspath, testRuntimeClasspath\nexample:lib:2.4.1=compileClasspath\nexample:test:3.0-SNAPSHOT=testRuntimeClasspath\nempty=annotationProcessor\n";
  expect(parseGradleLock(lock, 3)).toEqual({
    packages: [{ name: "example:lib", version: "2.4.1", ecosystem: "Maven", path: "example:lib:2.4.1" }],
    skipped: 1,
  });
  expect(() => parseGradleLock(lock, 2)).toThrow(/package limit/);
});

it("deduplicates Yarn Classic selectors and skips git and alternate registry sources", () => {
  const lock = [
    "# yarn lockfile v1",
    '"@scope/demo@^1.0.0", "@scope/demo@~1.2.0":',
    '  version "1.2.3"',
    '  resolved "https://registry.yarnpkg.com/@scope/demo/-/demo-1.2.3.tgz#example"',
    '"other@git+https://example.test/repo":',
    '  version "2.0.0"',
    '  resolved "https://example.test/repo#abc"',
  ].join("\n");
  expect(parseYarnClassicLock(lock, 3)).toMatchObject({
    packages: [{ name: "@scope/demo", version: "1.2.3" }], unsupportedSources: true,
  });
  expect(() => parseYarnClassicLock(lock, 1)).toThrow(/package limit/);
  expect(() => parseYarnClassicLock('__metadata:\n  version: 8\n', 3)).toThrow(/Yarn Classic/);
});

it("extracts resolved public npm coordinates from Deno v4 and v5, including peer contexts", () => {
  for (const version of ["4", "5"]) {
    const lock = { version, npm: { "react-dom@18.3.1_react@18.3.1": {}, "@scope/tool@1.2.3": {} } };
    expect(parseDenoLock(JSON.stringify(lock), 2)).toMatchObject({
      unsupportedSources: false, packages: [{ name: "react-dom", version: "18.3.1" }, { name: "@scope/tool", version: "1.2.3" }],
    });
    expect(parseDenoLock(JSON.stringify({ ...lock, jsr: { "@std/assert@1.0.0": {} } }), 2).unsupportedSources).toBe(true);
    expect(() => parseDenoLock(JSON.stringify(lock), 1)).toThrow(/package limit/);
  }
  expect(() => parseDenoLock('{"version":"5","npm":{"tool@latest":{}}}', 2)).toThrow(/exact npm version/);
});
it("deduplicates exact NuGet dependencies across frameworks", () => {
  const framework = { "Example.Lib": { type: "Direct", resolved: "1.2.3" } };
  expect(parseNuget(JSON.stringify({version:1, dependencies:{net8:framework,net9:framework}}), 2)).toEqual([
    {name:"Example.Lib", version:"1.2.3", ecosystem:"NuGet", path:"net8/Example.Lib"}
  ]);
  expect(() => parseNuget('{"version":1,"dependencies":{"net8":{"x":{"type":"Unknown"}}}}', 2)).toThrow();
});

it("reads Bundler's resolved public gem versions without treating nested constraints as pins", () => {
  const lock = "GEM\n  remote: https://rubygems.org/\n  specs:\n    rack (3.1.0)\n    rackup (2.2.1)\n      rack (>= 3)\n\nPLATFORMS\n  ruby\n\nDEPENDENCIES\n  rackup\n\nBUNDLED WITH\n   2.6.0\n";
  expect(parseGemfileLock(lock, 2).map(({ name, version, ecosystem }) => [name, version, ecosystem])).toEqual([
    ["rack", "3.1.0", "RubyGems"], ["rackup", "2.2.1", "RubyGems"],
  ]);
  expect(() => parseGemfileLock(lock.replace("rubygems.org", "gems.private.example"), 2)).toThrow(/public RubyGems/);
  expect(() => parseGemfileLock("GIT\n  remote: https://example.org/\n" + lock, 2)).toThrow(/unsupported/);
});
it("preserves local names and aliases for Lodash v4 replacements", () => {
  expect(migrateLodash("import { contains, compose as chain } from 'lodash';")).toBe("import { includes as contains, flowRight as chain } from 'lodash';");
  expect(migrateLodash("import { contains } from 'other';")).toBe("import { contains } from 'other';");
});

it("checks Composer runtime and developer locks and rejects development branches", async () => {
  const { parseComposer } = await import("../src/core/composer-lock");
  const project = {packages:[{name:"example/lib",version:"v1.2.3"}],"packages-dev":[{name:"example/tool",version:"2.0.0"}]};
  expect(parseComposer(JSON.stringify(project),2).map(p=>p.name)).toEqual(["example/lib","example/tool"]);
  project.packages[0].version = "dev-main";
  expect(()=>parseComposer(JSON.stringify(project),2)).toThrow();
});
