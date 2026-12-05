import { readFile } from "node:fs/promises";
import path from "node:path";
import { scanWithAdvisoryFallback, type AdvisoryScanOptions } from "./advisory-scan.ts";
import { GoSumInputError, parseGoSum } from "./go-sum.ts";
import { buildIncompleteReport } from "./report.ts";
import type { AuditReport } from "./types.ts";

export interface GoScanOptions extends AdvisoryScanOptions {
  maxBytes?: number;
  maxPackages?: number;
}

function messageOf(error: unknown): string { return error instanceof Error ? error.message : "Unknown Go scan error"; }

/** Queries OSV with Go module coordinates; no Go commands or project code are executed. */
export async function scanGoSumText(text: string, targetName: string, options: GoScanOptions = {}): Promise<AuditReport> {
  try {
    const packages = parseGoSum(text, { maxBytes: options.maxBytes, maxPackages: options.maxPackages });
    const report = await scanWithAdvisoryFallback(packages, targetName, options);
    report.dataSource = `${report.dataSource ?? "OSV.dev"} (Go go.sum entries; retained versions may be included)`;
    return report;
  } catch (error) {
    return buildIncompleteReport(targetName, 0, messageOf(error), undefined,
      error instanceof GoSumInputError ? "go.sum" : "OSV.dev (Go)", undefined, "Go");
  }
}

export async function scanGoSumProject(projectPath: string, options: GoScanOptions = {}): Promise<AuditReport> {
  const root = path.resolve(projectPath);
  const targetName = path.basename(root) || "go-project";
  try { return await scanGoSumText(await readFile(path.join(root, "go.sum"), "utf8"), targetName, options); }
  catch (error) {
    return buildIncompleteReport(targetName, 0, error instanceof Error && "code" in error && error.code === "ENOENT"
      ? "go.sum was not found" : messageOf(error), undefined, "go.sum", undefined, "Go");
  }
}
