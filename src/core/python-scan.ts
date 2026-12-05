import { readFile } from "node:fs/promises";
import path from "node:path";
import { scanWithAdvisoryFallback, type AdvisoryScanOptions } from "./advisory-scan.ts";
import { buildIncompleteReport } from "./report.ts";
import { parsePythonRequirements, RequirementsInputError } from "./python-requirements.ts";
import type { AuditReport } from "./types.ts";

function readableError(error: unknown): string { return error instanceof Error ? error.message : "Unknown scan error"; }

export async function scanPythonRequirementsText(text: string, targetName: string, options: AdvisoryScanOptions = {}): Promise<AuditReport> {
  try { return await scanWithAdvisoryFallback(parsePythonRequirements(text), targetName, options); }
  catch (error) {
    return buildIncompleteReport(targetName, 0, readableError(error), undefined,
      error instanceof RequirementsInputError ? "PyPI requirements.txt" : "OSV.dev (PyPI)", undefined, "PyPI");
  }
}

export async function scanPythonProject(projectPath: string, options: AdvisoryScanOptions = {}): Promise<AuditReport> {
  const absolutePath = path.resolve(projectPath);
  const targetName = path.basename(absolutePath) || "python-project";
  try {
    const text = await readFile(path.join(absolutePath, "requirements.txt"), "utf8");
    return await scanPythonRequirementsText(text, targetName, options);
  } catch (error) {
    return buildIncompleteReport(targetName, 0, error instanceof Error && "code" in error && error.code === "ENOENT"
      ? "requirements.txt was not found" : readableError(error), undefined, "PyPI requirements.txt", undefined, "PyPI");
  }
}
