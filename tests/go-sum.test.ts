import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoSumInputError, parseGoSum } from "../src/core/go-sum";
import { scanDependencyFileText } from "../src/core/upload-scan";
import { scanGoSumProject, scanGoSumText } from "../src/core/go-scan";
import { cacheAdvisories } from "../src/core/advisory-cache";

const HASH = "h1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const temporaryDirectories: string[] = [];

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
}

async function tempPath(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-go-sum-test-"));
  temporaryDirectories.push(directory);
  return path.join(directory, "cache.json");
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("read-only Go go.sum scanning", () => {
  it("parses module coordinates, decodes Go uppercase escapes, and deduplicates go.mod hashes", () => {
    expect(parseGoSum([
      `github.com/google/uuid v1.6.0 ${HASH}`,
      `github.com/google/uuid v1.6.0/go.mod ${HASH}`,
      `github.com/!azure/azure-sdk-for-go/sdk/azcore v1.12.0 ${HASH}`,
    ].join("\n"))).toEqual([
      { ecosystem: "Go", name: "github.com/google/uuid", version: "v1.6.0", path: "go.sum:1" },
      { ecosystem: "Go", name: "github.com/Azure/azure-sdk-for-go/sdk/azcore", version: "v1.12.0", path: "go.sum:3" },
    ]);
  });

  it("rejects malformed lines, invalid versions, unsupported hashes, and escaped paths", () => {
    for (const line of [
      "github.com/google/uuid v1.6.0",
      `github.com/google/uuid nope ${HASH}`,
      "github.com/google/uuid v1.6.0 h2:unsupported",
      `github.com/!BAD/uuid v1.6.0 ${HASH}`,
    ]) expect(() => parseGoSum(line)).toThrow(GoSumInputError);
  });

  it("enforces size and package-count limits and rejects an empty file", () => {
    const one = `github.com/google/uuid v1.6.0 ${HASH}`;
    expect(() => parseGoSum(one, { maxBytes: 8 })).toThrow(/maximum size/);
    expect(() => parseGoSum(`${one}\nexample.com/other v2.0.0 ${HASH}`, { maxPackages: 1 })).toThrow(/package limit/);
    expect(() => parseGoSum("\n\n")).toThrow(/no supported module records/);
  });

  it("sends only Go module coordinates to OSV and warns that retained versions may appear", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
    const report = await scanDependencyFileText("go.sum", `github.com/google/uuid v1.6.0 ${HASH}`, "go-service", {
      fetcher,
      cacheFilePath: await tempPath(),
    });
    expect(report).toMatchObject({ status: "clean", ecosystem: "Go", packagesScanned: 1, target: { name: "go-service" } });
    expect(report.dataSource).toContain("retained versions may be included");
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "github.com/google/uuid", ecosystem: "Go" }, version: "v1.6.0" }],
    });
    expect(String(fetcher.mock.calls[0][1]?.body)).not.toContain(HASH);
  });

  it("keeps provider failures incomplete and never falls back to npm for Go", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    const report = await scanGoSumText(`github.com/google/uuid v1.6.0 ${HASH}`, "go-service", {
      fetcher,
      cacheFilePath: await tempPath(),
    });
    expect(report).toMatchObject({ status: "incomplete", ecosystem: "Go", packagesScanned: 1 });
    expect(report.providerErrors?.join(" ").toLowerCase()).toContain("no non-osv advisory fallback");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("uses exact cached Go results offline but keeps the scan explicitly incomplete", async () => {
    const cacheFilePath = await tempPath();
    const text = `github.com/google/uuid v1.6.0 ${HASH}`;
    const [pkg] = parseGoSum(text);
    const updatedAt = await cacheAdvisories([{ package: pkg, vulnerabilities: [{ id: "GO-2025-0001" }] }], "OSV.dev", cacheFilePath);
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));

    const report = await scanGoSumText(text, "go-service", { fetcher, cacheFilePath });

    expect(report).toMatchObject({
      status: "incomplete",
      packagesScanned: 1,
      vulnerablePackages: 1,
      dataSource: expect.stringContaining("Local advisory cache"),
      cacheUpdatedAt: updatedAt,
      findings: [{ vulnerabilities: [{ id: "GO-2025-0001" }] }],
    });
    expect(report.providerErrors?.join(" ")).toContain("Online refresh failed");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not use a partial Go cache to produce a clean result", async () => {
    const cacheFilePath = await tempPath();
    const text = [
      `github.com/google/uuid v1.6.0 ${HASH}`,
      `github.com/stretchr/testify v1.9.0 ${HASH}`,
    ].join("\n");
    const [pkg] = parseGoSum(text);
    await cacheAdvisories([{ package: pkg, vulnerabilities: [] }], "OSV.dev", cacheFilePath);
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));

    const report = await scanGoSumText(text, "go-service", { fetcher, cacheFilePath });

    expect(report).toMatchObject({ status: "incomplete", packagesScanned: 2, vulnerablePackages: 0 });
    expect(report.dataSource).not.toContain("Local advisory cache");
    expect(report.providerErrors?.join(" ")).toContain("No non-OSV advisory fallback is configured for Go");
  });

  it("reads a project go.sum without running Go commands or source files", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-go-project-test-"));
    temporaryDirectories.push(directory);
    await writeFile(path.join(directory, "go.sum"), `github.com/google/uuid v1.6.0 ${HASH}\n`, "utf8");
    await writeFile(path.join(directory, "main.go"), "package main\nfunc main() { panic(\"must not run\") }\n", "utf8");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));

    const report = await scanGoSumProject(directory, { fetcher, cacheFilePath: path.join(directory, "cache.json") });

    expect(report).toMatchObject({ status: "clean", ecosystem: "Go", packagesScanned: 1, target: { name: path.basename(directory) } });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
