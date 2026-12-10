import path from "node:path";
import { ciCandidate, compareCandidateGroups, dockerCandidate, type UpgradeCandidate } from "./candidate-comparison.ts";
import { dependencyDiff } from "./dependency-diff.ts";
import { loadCiRun } from "./ci-upgrade-store.ts";
import { savedDashboardTrial } from "./dashboard-trial.ts";
import { loadSavedCiEvidence } from "./local-history.ts";
import { parseNpmLock } from "./npm-lock.ts";
import { readProjectFile } from "./project-check.ts";
import { loadStoredScan } from "./scan-history.ts";

const maxLockfile = 8 * 1024 * 1024;
const diffLines = (text: string) => text.split(/\r?\n/).filter(line => /^[+~-] /.test(line));

async function addedDockerChanges(directory: string, id: string, result: UpgradeCandidate) {
  if (!result.resolved) return result;
  const root = path.join(directory, "project-trials", id);
  try {
    const [before, after] = await Promise.all([readProjectFile(path.join(root, "before", "package-lock.json"), maxLockfile),
      readProjectFile(path.join(root, "after", "package-lock.json"), maxLockfile)]);
    const parse = (lock: string) => parseNpmLock(JSON.parse(lock.replace(/^\uFEFF/, "")));
    return { ...result, dependencyChanges: diffLines(dependencyDiff(parse(before), parse(after))) };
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
    Promise.all((docker ? [docker, ...docker.previous] : []).map(async entry => {
      const result = dockerCandidate(entry.id, entry.recordedAt, entry.report);
      return result ? addedDockerChanges(dir, entry.id, result) : null;
    })),
  ]);
  const results = [...hostedResults, ...dockerResults].filter((item): item is UpgradeCandidate => item !== null);
  return { project: scan.report.target.name, groups: compareCandidateGroups(results),
    verifiedInput: Boolean(scan.lockDigest), recordedAt: scan.report.generatedAt };
}
