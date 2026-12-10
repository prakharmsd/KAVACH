import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import type { AuditReport } from "./types.ts";

const SCAN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HISTORY_LIMIT = 25;
const DASHBOARD_RESULT_FILES = ["audit-report.json", "trial-report.json", "regression-demo.json", "latest-project-test.json"];

export interface StoredScanRecord {
  id: string;
  fileName: string;
  report: AuditReport;
  lockDigest?: string;
  directPackages?: string[];
}

export interface ScanHistoryEntry {
  id: string;
  fileName: string;
  targetName: string;
  generatedAt: string;
  status: AuditReport["status"];
  packagesScanned: number;
  vulnerablePackages: number;
}

function defaultReportsDirectory(): string {
  return path.join(process.cwd(), "reports");
}

function isAuditReport(value: unknown): value is AuditReport {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Partial<AuditReport>;
  return report.schemaVersion === 1
    && typeof report.generatedAt === "string"
    && typeof report.target?.name === "string"
    && ["clean", "findings", "incomplete"].includes(String(report.status))
    && Array.isArray(report.findings);
}

function scanFilePath(id: string, reportsDirectory: string): string | null {
  if (!SCAN_ID_PATTERN.test(id)) return null;
  return path.join(reportsDirectory, "scans", `${id}.json`);
}

export async function saveScanRecord(
  report: AuditReport,
  fileName: string,
  reportsDirectory = defaultReportsDirectory(),
  lockDigest?: string,
  directPackages?: string[],
): Promise<StoredScanRecord> {
  const record: StoredScanRecord = {
    id: randomUUID(),
    fileName: path.basename(fileName) || "package-lock.json",
    report,
    lockDigest,
    directPackages,
  };
  const historyDirectory = path.join(reportsDirectory, "scans");
  await mkdir(historyDirectory, { recursive: true });
  await writeFile(path.join(historyDirectory, `${record.id}.json`), `${JSON.stringify(record, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });

  const latestPath = path.join(reportsDirectory, "audit-report.json");
  const temporaryPath = `${latestPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await rename(temporaryPath, latestPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  return record;
}

export async function loadStoredScan(
  id: string,
  reportsDirectory = defaultReportsDirectory(),
): Promise<StoredScanRecord | null> {
  const scanPath = scanFilePath(id, reportsDirectory);
  if (!scanPath) return null;
  try {
    const record = JSON.parse(await readFile(scanPath, "utf8")) as StoredScanRecord;
    if (record.id !== id || typeof record.fileName !== "string" || !isAuditReport(record.report)) return null;
    return record;
  } catch {
    return null;
  }
}

export async function listScanHistory(
  reportsDirectory = defaultReportsDirectory(),
  limit = HISTORY_LIMIT,
): Promise<ScanHistoryEntry[]> {
  const historyDirectory = path.join(reportsDirectory, "scans");
  const entries = await readdir(historyDirectory, { withFileTypes: true }).catch(() => []);
  const records = await Promise.all(entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => loadStoredScan(entry.name.slice(0, -5), reportsDirectory)));

  return records
    .filter((record): record is StoredScanRecord => record !== null)
    .map(({ id, fileName, report }) => ({
      id,
      fileName,
      targetName: report.target.name,
      generatedAt: report.generatedAt,
      status: report.status,
      packagesScanned: report.packagesScanned,
      vulnerablePackages: report.vulnerablePackages,
    }))
    .sort((left, right) => right.generatedAt.localeCompare(left.generatedAt))
    .slice(0, Math.max(0, limit));
}

export async function deleteStoredScan(id: string, reportsDirectory = defaultReportsDirectory()): Promise<boolean> {
  const scanPath = scanFilePath(id, reportsDirectory);
  if (!scanPath) return false;
  const stored = await loadStoredScan(id, reportsDirectory);
  try {
    await unlink(scanPath);
    await unlink(path.join(reportsDirectory, "scans", id + ".local.json")).catch(() => undefined);
    await unlink(path.join(reportsDirectory, "scans", id + ".ci.json")).catch(() => undefined);
    await unlink(path.join(reportsDirectory, "scans", id + ".trial")).catch(() => undefined);
    const scanDirectory = path.dirname(scanPath);
    const files = await readdir(scanDirectory).catch(() => []);
    await Promise.all(files.filter(file => file.startsWith(id + ".") && (file.endsWith(".advisories.json") || file.endsWith(".dependency-diff.txt") || file.endsWith(".ci-status.json")))
      .map(file => unlink(path.join(scanDirectory, file)).catch(() => undefined)));
    if (stored) {
      const latestPath = path.join(reportsDirectory, "audit-report.json");
      try {
        const latest = JSON.parse(await readFile(latestPath, "utf8")) as AuditReport;
        if (latest.generatedAt === stored.report.generatedAt && latest.target.name === stored.report.target.name) await unlink(latestPath);
      } catch { /* Latest report is absent or unreadable; the saved scan was still deleted. */ }
    }
    return true;
  } catch { return false; }
}

export async function hasSavedDashboardResults(reportsDirectory = defaultReportsDirectory()): Promise<boolean> {
  const files = await Promise.all(DASHBOARD_RESULT_FILES.map(async file => {
    // Dashboard history is created at runtime and should stay out of deployment bundles.
    try { return (await stat(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ reportsDirectory, file))).isFile(); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }));
  return files.some(Boolean);
}

export async function clearScanHistory(reportsDirectory = defaultReportsDirectory()): Promise<void> {
  await rm(path.join(reportsDirectory, "scans"), { recursive: true, force: true });
  await mkdir(path.join(reportsDirectory, "scans"), { recursive: true });
  await Promise.all(DASHBOARD_RESULT_FILES.map(file => rm(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ reportsDirectory, file), { force: true })));
}
