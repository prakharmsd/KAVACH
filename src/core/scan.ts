import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseNpmLock } from "./npm-lock.ts";
import { scanWithAdvisoryFallback, type AdvisoryScanOptions } from "./advisory-scan.ts";
import { buildIncompleteReport } from "./report.ts";
import type { AuditReport } from "./types.ts";
import { npmFindingGuidance } from "./upgrade-suggestions.ts";

function readableError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Unknown scan error";
}

export async function scanNpmProject(
  projectPath: string,
  options: AdvisoryScanOptions = {},
): Promise<AuditReport> {
  const absolutePath = path.resolve(projectPath);
  const targetName = path.basename(absolutePath) || "npm-project";
  let packages = [] as ReturnType<typeof parseNpmLock>;
  let lock: unknown;

  try {
    const rawLock = await readFile(path.join(absolutePath, "package-lock.json"), "utf8");
    lock = JSON.parse(rawLock);
    packages = parseNpmLock(lock);
  } catch (error) {
    const reason = error instanceof Error && error.name === "SyntaxError"
      ? "package-lock.json is not valid JSON"
      : error instanceof Error && "code" in error && error.code === "ENOENT"
        ? "package-lock.json was not found"
        : readableError(error);
    return buildIncompleteReport(targetName, 0, reason);
  }

  const report = await scanWithAdvisoryFallback(packages, targetName, options);
  report.npmGuidance = npmFindingGuidance(lock, report.findings);
  return report;
}
