import { readFile } from "node:fs/promises";
import path from "node:path";
import { scanWithAdvisoryFallback, type AdvisoryScanOptions } from "./advisory-scan.ts";
import { buildIncompleteReport } from "./report.ts";
import { CargoLockInputError, parseCargoLock } from "./cargo-lock.ts";
import type { AuditReport } from "./types.ts";

function messageOf(error: unknown): string { return error instanceof Error ? error.message : "Unknown Cargo scan error"; }

export async function scanCargoLockText(text: string, targetName: string, options: AdvisoryScanOptions = {}): Promise<AuditReport> {
  try { return await scanWithAdvisoryFallback(parseCargoLock(text), targetName, options); }
  catch (error) {
    return buildIncompleteReport(targetName, 0, messageOf(error), undefined,
      error instanceof CargoLockInputError ? "Cargo.lock" : "OSV.dev (crates.io)", undefined, "crates.io");
  }
}

export async function scanCargoProject(projectPath: string, options: AdvisoryScanOptions = {}): Promise<AuditReport> {
  const root = path.resolve(projectPath);
  const target = path.basename(root) || "rust-project";
  try { return await scanCargoLockText(await readFile(path.join(root, "Cargo.lock"), "utf8"), target, options); }
  catch (error) {
    return buildIncompleteReport(target, 0, messageOf(error), undefined, "Cargo.lock", undefined, "crates.io");
  }
}
