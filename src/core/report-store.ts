import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AuditReport } from "./types";
import type { UpgradeTrialReport } from "./trial";

export async function loadLatestReport(): Promise<AuditReport | null> {
  try {
    const reportPath = path.join(process.cwd(), "reports", "audit-report.json");
    const json = await readFile(reportPath, "utf8");
    const report = JSON.parse(json) as AuditReport;
    if (report.schemaVersion !== 1 || !Array.isArray(report.findings)) return null;
    return report;
  } catch {
    return null;
  }
}

export async function loadLatestTrialReport(): Promise<UpgradeTrialReport | null> {
  try {
    const reportPath = path.join(process.cwd(), "reports", "trial-report.json");
    const json = await readFile(reportPath, "utf8");
    const report = JSON.parse(json) as UpgradeTrialReport;
    if (report.schemaVersion !== 1 || !Array.isArray(report.commands) || !report.package) return null;
    return report;
  } catch {
    return null;
  }
}
