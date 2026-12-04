import { describe, expect, it } from "vitest";
import { parseNpmLock } from "../src/core/npm-lock";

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
