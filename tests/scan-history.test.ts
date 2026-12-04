import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildIncompleteReport } from "../src/core/report";
import { loadStoredScan, saveScanRecord, listScanHistory } from "../src/core/scan-history";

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
});
