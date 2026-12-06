import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { advisoryCacheStatus, cacheAdvisories, lookupCachedAdvisories, shouldAutoRefreshCache } from "../src/core/advisory-cache";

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

  it("reports local cache counts and freshness separately by ecosystem", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-cache-test-"));
    directories.push(directory);
    const filePath = path.join(directory, "cache.json");
    await cacheAdvisories([
      { package: { name: "demo", version: "1.0.0", path: "package-lock.json" }, vulnerabilities: [] },
      { package: { name: "github.com/google/uuid", version: "v1.6.0", ecosystem: "Go", path: "go.sum:1" }, vulnerabilities: [] },
    ], "OSV.dev", filePath);

    expect(await advisoryCacheStatus(filePath)).toMatchObject({
      entries: 2,
      ecosystems: {
        npm: { entries: 1 },
        Go: { entries: 1 },
      },
    });
    expect(await advisoryCacheStatus(filePath)).toMatchObject({
      ecosystems: { Go: { updatedAt: expect.any(String) } },
    });
  });

  it("auto-refreshes when any ecosystem has stale entries even if another was recently updated", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-cache-test-"));
    directories.push(directory);
    const filePath = path.join(directory, "cache.json");
    await cacheAdvisories([
      { package: { name: "demo", version: "1.0.0", path: "package-lock.json" }, vulnerabilities: [] },
      { package: { name: "github.com/google/uuid", version: "v1.6.0", ecosystem: "Go", path: "go.sum:1" }, vulnerabilities: [] },
    ], "OSV.dev", filePath);
    const now = Date.now();
    const cache = JSON.parse(await readFile(filePath, "utf8")) as {
      entries: Record<string, { updatedAt: string }>;
    };
    cache.entries["demo\u00001.0.0"].updatedAt = new Date(now - 60 * 60 * 1000).toISOString();
    cache.entries["Go\u0000github.com/google/uuid\u0000v1.6.0"].updatedAt = new Date(now - 25 * 60 * 60 * 1000).toISOString();
    await writeFile(filePath, JSON.stringify(cache), "utf8");

    expect(await shouldAutoRefreshCache(filePath, now)).toBe(true);
  });
});
