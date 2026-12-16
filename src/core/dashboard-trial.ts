import { readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CompatibilitySummary } from "./compatibility-copy.ts";
import type { CheckScript } from "./project-check.ts";

type LocalOutcome = "passed" | "failed" | "not run";
interface SavedLocalVerification {
  name: string;
  to: string;
  script: CheckScript;
  before: LocalOutcome;
  after: LocalOutcome;
}

export async function savedLocalVerification(scanId: string, reportsDirectory = path.resolve("reports")): Promise<(SavedLocalVerification & { savedAt: string }) | null> {
  if (!/^[a-f0-9-]{36}$/.test(scanId)) return null;
  try {
    const file = path.join(reportsDirectory, "scans", scanId + ".local.json");
    const [raw, metadata] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    const report = JSON.parse(raw) as SavedLocalVerification;
    if (!report || typeof report.name !== "string" || typeof report.to !== "string") return null;
    return { ...report, savedAt: metadata.mtime.toISOString() };
  } catch {
    return null;
  }
}

export interface DashboardTrial extends CompatibilitySummary {
  workspace?: string;
  error: string;
  checks: { name: string; exit: number | null; diagnostic: string }[];
  changes: string[];
}

const trialId = /^[a-f0-9-]{36}$/;

async function dockerTrialIds(file: string): Promise<string[]> {
  const pointer = await readFile(file, "utf8").catch(() => "");
  if (trialId.test(pointer)) return [pointer];
  try {
    const ids: unknown = JSON.parse(pointer);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && trialId.test(id)) : [];
  } catch { return []; }
}

async function loadDockerTrial(id: string, reportsDirectory: string) {
  const file = path.join(reportsDirectory, "project-trials", id, "report.json");
  try {
    const [contents, metadata] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    const report: DashboardTrial = JSON.parse(contents);
    return { id, report, recordedAt: metadata.mtimeMs };
  } catch { return null; }
}

export async function savedDashboardTrial(scanId: string, reportsDirectory = path.resolve("reports")) {
  if (!trialId.test(scanId)) return null;
  const ids = await dockerTrialIds(path.join(reportsDirectory, "scans", scanId + ".trial"));
  const [latest, ...previous] = (await Promise.all(ids.map(id => loadDockerTrial(id, reportsDirectory)))).filter(trial => trial !== null);
  return latest ? { ...latest, previous } : null;
}

export async function recordDockerTrial(scanId: string, id: string) {
  if (!trialId.test(scanId) || !trialId.test(id)) throw new Error("Invalid scan or trial ID");
  const file = path.resolve("reports", "scans", scanId + ".trial");
  const temporary = file + "." + id;
  try {
    const previous = await dockerTrialIds(file);
    await writeFile(temporary, JSON.stringify([id, ...previous.filter(prior => prior !== id)]), { flag: "wx" });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
