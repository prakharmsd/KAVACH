import path from "node:path";
import { createHash } from "node:crypto";
import { ciCandidate, compareCandidateGroups, dockerCandidate, type CandidateCheck, type UpgradeCandidate } from "./candidate-comparison.ts";
import { dependencyDiff } from "./dependency-diff.ts";
import { loadCiRun } from "./ci-upgrade-store.ts";
import { savedDashboardTrial, type DashboardTrial } from "./dashboard-trial.ts";
import { loadSavedCiEvidence } from "./local-history.ts";
import { localTrialEvidence } from "./local-trial-evidence.ts";
import { parseNpmLock, workspaceDependencyLocation } from "./npm-lock.ts";
import { readProjectFile } from "./project-check.ts";
import { loadStoredScan } from "./scan-history.ts";

const maxLockfile = 8 * 1024 * 1024;
const diffLines = (text: string) => text.split(/\r?\n/).filter(line => /^[+~-] /.test(line));

async function savedDockerCandidate(directory: string, { id, recordedAt, report }: { id: string; recordedAt: number; report: DashboardTrial }) {
  const result = dockerCandidate(id, recordedAt, report);
  if (!result?.resolved) return result;
  const root = path.join(directory, "project-trials", id);
  try {
    const [before, after, supplemental] = await Promise.all([readProjectFile(path.join(root, "before", "package-lock.json"), maxLockfile),
      readProjectFile(path.join(root, "after", "package-lock.json"), maxLockfile), localTrialEvidence(root)]);
    const parse = (lock: string) => parseNpmLock(JSON.parse(lock.replace(/^\uFEFF/, "")));
    const installed = parse(after);
    const packages = Object.fromEntries(installed.map(pkg => [pkg.path, pkg]));
    const location = workspaceDependencyLocation(packages, report.name, report.workspace);
    const resolved = location && packages[location]?.name === report.name ? packages[location].version : undefined;
    const dependencyChanges = diffLines(dependencyDiff(parse(before), installed));
    if (!supplemental) return { ...result, resolved, dependencyChanges };
    const checks = supplemental.checks.flatMap<CandidateCheck>(check => [
      { name: check.name, phase: "Before", result: check.before },
      { name: check.name, phase: "After", result: check.after },
    ]);
    const contextKey = /^[a-f0-9]{64}$/.test(supplemental.sourceDigest ?? "") ? JSON.stringify([
      "local-docker", createHash("sha256").update(before).digest("hex"), supplemental.sourceDigest,
      report.workspace, report.checkScript, supplemental.checks.map(check => check.name),
    ]) : undefined;
    const candidate = dockerCandidate(id, recordedAt, report, { resolved, comparison: supplemental.comparison, checks, contextKey });
    return candidate && { ...candidate, dependencyChanges };
  } catch { return result; }
}

export async function loadCandidateComparison(scanId: string, dir = path.resolve("reports")) {
  const scan = await loadStoredScan(scanId, dir);
  if (!scan || scan.fileName !== "package-lock.json") return null;
  const [hosted, docker] = scan.lockDigest
    ? await Promise.all([loadCiRun(scanId, dir), savedDashboardTrial(scanId, dir)]) : [null, null];
  const [hostedResults, dockerResults] = await Promise.all([
    Promise.all((hosted ? [hosted, ...hosted.previous] : []).map(async run => {
      const { attempts, advisories } = await loadSavedCiEvidence(scanId, run.id, dir);
      const latest = attempts.find(status => status.status === "completed");
      if (!latest) return null;
      const advisory = advisories.find(item => item.attempt === latest.runAttempt && item.commit === latest.commit);
      const result = ciCandidate(run, latest, advisory, scanId);
      if (!result || !advisory?.hasDiff || !result.advisory) return result;
      const file = path.join(dir, "scans", `${scanId}.${run.id}.${advisory.attempt}.dependency-diff.txt`);
      const diff = await readProjectFile(file, 2 * maxLockfile).catch(() => null);
      return diff ? { ...result, dependencyChanges: diffLines(diff) } : result;
    })),
    Promise.all((docker ? [docker, ...docker.previous] : []).map(entry => savedDockerCandidate(dir, entry))),
  ]);
  const results = [...hostedResults, ...dockerResults].filter((item): item is UpgradeCandidate => item !== null);
  return { project: scan.report.target.name, groups: compareCandidateGroups(results),
    verifiedInput: Boolean(scan.lockDigest), recordedAt: scan.report.generatedAt };
}
