import { describe, expect, it } from "vitest";
import { parseLegacyNpmLock, parseNpmLock } from "../src/core/npm-lock";

describe("parseNpmLock", () => {
  it("reads v3 lockfiles and resolves scoped names from package paths", () => {
    const packages = parseNpmLock({
      name: "fixture",
      lockfileVersion: 3,
      packages: {
        "": { name: "fixture", version: "1.0.0" },
        "node_modules/lodash": { version: "4.17.20" },
        "node_modules/@demo/parser": { version: "2.1.0" },
      },
    });

    expect(packages).toEqual([
      { name: "lodash", version: "4.17.20", path: "node_modules/lodash" },
      { name: "@demo/parser", version: "2.1.0", path: "node_modules/@demo/parser" },
    ]);
  });

  it("supports v2 lockfiles and skips linked or unversioned entries", () => {
    const packages = parseNpmLock({
      lockfileVersion: 2,
      packages: {
        "": { name: "fixture", version: "1.0.0" },
        "node_modules/linked": { link: true, resolved: "packages/linked" },
        "node_modules/unversioned": { dev: true },
        "node_modules/real": { version: "3.2.1" },
      },
    });

    expect(packages).toEqual([
      { name: "real", version: "3.2.1", path: "node_modules/real" },
    ]);
  });

  it("rejects unsupported lockfile versions and malformed package data", () => {
    expect(() => parseNpmLock({ lockfileVersion: 1, dependencies: {} })).toThrow(
      /lockfileVersion 2 or 3/,
    );
    expect(() => parseNpmLock({ lockfileVersion: 3, packages: [] })).toThrow(
      /packages object/,
    );
  });
});

it("scans exact public-registry v1 entries without treating them as trial lockfiles", () => {
  const entry = (name: string) => ({ version: "1.0.0", resolved: `https://registry.npmjs.org/${name}/-/${name}-1.0.0.tgz` });
  const lock = { lockfileVersion: 1, dependencies: { parent: { ...entry("parent"), dependencies: { child: entry("child") } } } };
  expect(parseLegacyNpmLock(lock, 5).map(pkg => pkg.path)).toEqual(["node_modules/parent", "node_modules/parent/node_modules/child"]);
  expect(() => parseLegacyNpmLock(lock, 1)).toThrow(/package limit/);
  expect(() => parseLegacyNpmLock({ ...lock, dependencies: { parent: { ...entry("parent"), resolved: "file:../parent" } } }, 5)).toThrow(/public registry/);
  expect(() => parseNpmLock(lock)).toThrow(/lockfileVersion 2 or 3/);
});
