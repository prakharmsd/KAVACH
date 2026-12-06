import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scanNpmProject } from "../src/core/scan";
import { cacheAdvisories } from "../src/core/advisory-cache";

const temporaryDirectories: string[] = [];

async function projectWithLock(lock: unknown): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-scan-"));
  temporaryDirectories.push(directory);
  await writeFile(path.join(directory, "package-lock.json"), JSON.stringify(lock), "utf8");
  return directory;
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

async function scan(directory: string, options: Parameters<typeof scanNpmProject>[1] = {}) {
  return scanNpmProject(directory, { ...options, cacheFilePath: path.join(directory, ".kavach-test-cache", "advisory-cache.json") });
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true }),
  ));
});

describe("scanNpmProject", () => {
  it("marks unsupported lockfiles incomplete without querying OSV", async () => {
    const directory = await projectWithLock({ lockfileVersion: 1, dependencies: {} });
    const fetcher = vi.fn<typeof fetch>();

    const report = await scan(directory, { fetcher });

    expect(report).toMatchObject({ status: "incomplete", packagesScanned: 0 });
    expect(report.error).toMatch(/lockfileVersion 2 or 3/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not report a clean scan when OSV is unavailable", async () => {
    const directory = await projectWithLock({
      lockfileVersion: 3,
      packages: { "": {}, "node_modules/demo": { version: "1.0.0" } },
    });
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("network timeout"));

    const report = await scan(directory, { fetcher });

    expect(report.status).toBe("incomplete");
    expect(report.error).toBe("network timeout");
    expect(report.packagesScanned).toBe(1);
  });

  it("preserves exact cached npm findings but marks stale offline data incomplete", async () => {
    const directory = await projectWithLock({
      lockfileVersion: 3,
      packages: { "": {}, "node_modules/demo": { version: "1.0.0" } },
    });
    const cacheFilePath = path.join(directory, ".kavach-test-cache", "advisory-cache.json");
    await cacheAdvisories([{
      package: { name: "demo", version: "1.0.0", path: "node_modules/demo" },
      vulnerabilities: [{ id: "GHSA-cached", summary: "Cached finding" }],
    }], "OSV.dev", cacheFilePath);
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    const npmAuditFetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));

    const report = await scan(directory, { fetcher, npmAuditFetcher });

    expect(report).toMatchObject({
      status: "incomplete",
      packagesScanned: 1,
      vulnerablePackages: 1,
      findings: [{ vulnerabilities: [{ id: "GHSA-cached" }] }],
    });
    expect(report.providerErrors?.join(" ")).toContain("Cached results may be stale");
  });

  it("reports an explicit clean result only after a successful empty OSV response", async () => {
    const directory = await projectWithLock({
      lockfileVersion: 3,
      packages: { "": {}, "node_modules/demo": { version: "1.0.0" } },
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ results: [{}] }));

    const report = await scan(directory, { fetcher });

    expect(report).toMatchObject({ status: "clean", packagesScanned: 1, vulnerablePackages: 0 });
  });

  it("reports findings only after advisory details are fetched", async () => {
    const directory = await projectWithLock({
      lockfileVersion: 3,
      packages: { "": {}, "node_modules/demo": { version: "1.0.0" } },
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response({ results: [{ vulns: [{ id: "GHSA-demo" }] }] }))
      .mockResolvedValueOnce(response({ id: "GHSA-demo", summary: "Demo issue" }));

    const report = await scan(directory, { fetcher });

    expect(report).toMatchObject({ status: "findings", packagesScanned: 1, vulnerablePackages: 1 });
    expect(report.findings[0].vulnerabilities[0].summary).toBe("Demo issue");
  });
});
