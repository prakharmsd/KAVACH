import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AdvisoryComparison } from "./upgrade-advisories.ts";
import type { UpgradeVerdict } from "./upgrade-verdict.ts";

export const candidateDemoPath = "reports/candidate-demo.json";
export const projectListCheck = "Open the signed-in project list";
export const workspaceBuildCheck = "Build workspace";

type CheckResult = "Passed" | "Failed" | "Not recorded";
type RunSummary = { version: string; build: CheckResult; projectList: CheckResult };
type CandidateSummary = RunSummary & { advisoriesCleared: number | null; verdict: Pick<UpgradeVerdict, "tone" | "title" | "reason"> };
interface RunEvidence { version: string; checks: { name: string; exit: number | null }[] }

export interface CandidateDemoEvidence {
  dependency: string;
  recordedAt: string;
  baseline: RunSummary;
  candidates: readonly CandidateSummary[];
  frames?: Record<string, { src: string; width: number; height: number; sha256: string }>;
}

function summarize(run: RunEvidence): RunSummary {
  if (typeof run.version !== "string" || !Array.isArray(run.checks)) throw new Error("Invalid fixture run.");
  function result(name: string): CheckResult {
    const exit = run.checks.find(check => check.name === name)?.exit;
    return exit === 0 ? "Passed" : typeof exit === "number" ? "Failed" : "Not recorded";
  }
  return { version: run.version, build: result(workspaceBuildCheck), projectList: result(projectListCheck) };
}

export function compactCandidateDemo(raw: unknown): CandidateDemoEvidence | null {
  try {
    const report = raw as {
      schemaVersion: number; dependency: string; recordedAt: string; baseline: RunEvidence;
      candidates: (RunEvidence & { advisories: AdvisoryComparison; verdict: UpgradeVerdict })[];
    };
    const time = Date.parse(report.recordedAt);
    if (report.schemaVersion !== 1 || typeof report.dependency !== "string" || !Number.isFinite(time) ||
      !Array.isArray(report.candidates) || report.candidates.length !== 2) return null;
    const candidates = report.candidates.map(candidate => {
      const { tone, title, reason } = candidate.verdict;
      if (!["ready", "regression", "inconclusive", "pending"].includes(tone) || typeof title !== "string" || typeof reason !== "string") {
        throw new Error("Invalid fixture verdict.");
      }
      return { ...summarize(candidate), verdict: { tone, title, reason },
        advisoriesCleared: candidate.advisories.status === "complete" ? candidate.advisories.cleared.length : null };
    });
    if (candidates[0].version === candidates[1].version) return null;
    return { dependency: report.dependency, recordedAt: new Date(time).toISOString(), baseline: summarize(report.baseline), candidates };
  } catch {
    return null;
  }
}

export async function loadCandidateDemo(): Promise<CandidateDemoEvidence | null> {
  try { return compactCandidateDemo(JSON.parse(await readFile(/*turbopackIgnore: true*/ path.resolve(candidateDemoPath), "utf8"))); }
  catch { return null; }
}
