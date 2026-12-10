import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildIncompleteReport } from "../src/core/report";
import { clearScanHistory, hasSavedDashboardResults, loadStoredScan, saveScanRecord, listScanHistory } from "../src/core/scan-history";

const temporaryDirectories: string[] = [];

async function makeReportsDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-history-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true }),
  ));
});

describe("local scan history", () => {
  it("keeps each scan and updates the latest dashboard report", async () => {
    const reportsDirectory = await makeReportsDirectory();
    const first = await saveScanRecord(
      buildIncompleteReport("payments", 3, "network timeout", "2026-12-04T10:00:00.000Z"),
      "package-lock.json",
      reportsDirectory,
    );
    const second = await saveScanRecord(
      buildIncompleteReport("catalog", 5, "OSV unavailable", "2026-12-04T11:00:00.000Z"),
      "package-lock.json",
      reportsDirectory,
    );

    expect((await loadStoredScan(first.id, reportsDirectory))?.report.target.name).toBe("payments");
    expect((await loadStoredScan(second.id, reportsDirectory))?.report.target.name).toBe("catalog");
    expect((await listScanHistory(reportsDirectory)).map((scan) => scan.targetName)).toEqual(["catalog", "payments"]);
    expect(JSON.parse(await readFile(path.join(reportsDirectory, "audit-report.json"), "utf8")).target.name).toBe("catalog");
  });

  it("rejects IDs that are not UUIDs instead of resolving arbitrary paths", async () => {
    const reportsDirectory = await makeReportsDirectory();
    await expect(loadStoredScan("..\\secrets", reportsDirectory)).resolves.toBeNull();
  });

  it("clears saved dashboard results even when there are no project scans", async () => {
    const reportsDirectory = await makeReportsDirectory();
    const resultFiles = ["audit-report.json", "trial-report.json", "regression-demo.json", "latest-project-test.json"];
    await Promise.all(resultFiles.map(file => writeFile(path.join(reportsDirectory, file), "{}")));
    const advisoryCache = path.join(reportsDirectory, "advisory-cache.json");
    await writeFile(advisoryCache, "{}", "utf8");

    expect(await listScanHistory(reportsDirectory)).toEqual([]);
    expect(await hasSavedDashboardResults(reportsDirectory)).toBe(true);

    await clearScanHistory(reportsDirectory);

    for (const file of resultFiles) await expect(readFile(path.join(reportsDirectory, file))).rejects.toMatchObject({ code: "ENOENT" });
    expect(await hasSavedDashboardResults(reportsDirectory)).toBe(false);
    expect(await readFile(advisoryCache, "utf8")).toBe("{}");
  });
});
