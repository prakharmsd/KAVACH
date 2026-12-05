import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cacheAdvisories, lookupCachedAdvisories } from "../src/core/advisory-cache";

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))));

describe("ecosystem-aware advisory cache", () => {
  it("keeps same-name and same-version packages isolated by ecosystem", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-cache-test-"));
    directories.push(directory);
    const filePath = path.join(directory, "cache.json");
    const npm = { name: "demo", version: "1.0.0", path: "node_modules/demo" };
    const pypi = { ...npm, ecosystem: "PyPI" as const, path: "requirements.txt:1" };
    await cacheAdvisories([
      { package: npm, vulnerabilities: [{ id: "GHSA-npm" }] },
      { package: pypi, vulnerabilities: [{ id: "GHSA-pypi" }] },
    ], "test", filePath);

    const npmResult = await lookupCachedAdvisories([npm], filePath);
    const pypiResult = await lookupCachedAdvisories([pypi], filePath);
    expect(npmResult?.packages[0].vulnerabilities.map(({ id }) => id)).toEqual(["GHSA-npm"]);
    expect(pypiResult?.packages[0].vulnerabilities.map(({ id }) => id)).toEqual(["GHSA-pypi"]);
  });
});
