import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { loadLatestReport } from "../src/core/report-store";

it("keeps the fallback report visible only in the server session that scanned it", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "kavach-report-"));
  try {
    const report = { schemaVersion: 1, generatedAt: "2026-12-18T12:00:00.000Z", findings: [] };
    await writeFile(path.join(directory, "audit-report.json"), JSON.stringify(report));
    const scannedAt = Date.parse(report.generatedAt);
    expect(await loadLatestReport(directory, scannedAt - 1)).toEqual(report);
    expect(await loadLatestReport(directory, scannedAt - 1)).toEqual(report);
    expect(await loadLatestReport(directory, scannedAt + 1)).toBeNull();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
