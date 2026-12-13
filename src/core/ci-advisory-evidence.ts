import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, mkdtemp, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { CiRun } from "./ci-upgrade.ts";
import { readCiStatus } from "./ci-upgrade-store.ts";
import { readProjectFile } from "./project-check.ts";
import { MAX_LOCKFILE_BYTES, scanNpmLockText } from "./upload-scan.ts";
import { compareUpgradeAdvisories, transitiveAdvisoryResult, verifiedLockfile, type AdvisoryComparison, type LockfileEvidence } from "./upgrade-advisories.ts";
import { dependencyDiff } from "./dependency-diff.ts";
import { parseNpmLock } from "./npm-lock.ts";
import { installedDependencyScope } from "./upgrade-suggestions.ts";

const exec = promisify(execFile);
const checking = new Map<string, Promise<CiAdvisoryEvidence>>();

export type CiAdvisoryEvidence = AdvisoryComparison & {
  runId: number;
  attempt: number;
  commit: string;
  from?: string;
  to?: string;
  hasDiff?: boolean;
  lockfiles?: { before: string; after: string };
  outsideDependencyScope?: { count: number; examples: string[] };
  transitiveFinding?: ReturnType<typeof transitiveAdvisoryResult>;
};

export function ciDiffFile(scanId: string, runId: number, attempt: number) {
  if (!/^[a-f0-9-]{36}$/.test(scanId) || !Number.isSafeInteger(runId) || runId < 1 || !Number.isSafeInteger(attempt) || attempt < 1) {
    throw new Error("Invalid trial reference.");
  }
  return path.resolve("reports", "scans", `${scanId}.${runId}.${attempt}.dependency-diff.txt`);
}

async function installedLockfile(run: CiRun, expected: LockfileEvidence) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-ci-lock-"));
  try {
    try {
      await exec("gh", ["run", "download", String(run.id), "--repo", run.repo,
        "--name", `kavach-lockfile-${expected.phase}-${expected.attempt}`, "--dir", directory],
      { timeout: 25_000, maxBuffer: 1024 * 1024, windowsHide: true });
    } catch {
      throw new Error("This run's lockfile artifact is unavailable. Use a fresh run of the updated KAVACH workflow, or check artifact access.");
    }
    const metadata = JSON.parse(await readProjectFile(path.join(directory, "evidence.json"), 4096)) as Record<string, unknown>;
    const text = await readProjectFile(path.join(directory, "package-lock.json"), MAX_LOCKFILE_BYTES);
    return { text, version: verifiedLockfile(metadata, text, expected) };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function checkCiAdvisories(scanId: string, target: string, digest: string, run: CiRun, attempt: number, refresh: boolean) {
  const key = scanId + ":" + run.id + ":" + attempt;
  const active = checking.get(key);
  if (active) return active;
  const operation = (async (): Promise<CiAdvisoryEvidence> => {
    if (!/^[a-f0-9-]{36}$/.test(scanId) || !Number.isSafeInteger(attempt) || attempt < 1) throw new Error("Invalid trial reference.");
    const status = await readCiStatus(run, attempt);
    if (status.status !== "completed" || status.runAttempt !== attempt || !/^[a-f\d]{40}$/.test(status.commit ?? "")) {
      throw new Error("Wait for the selected GitHub Actions attempt to finish or refresh the trial.");
    }
    const commit = status.commit!;
    const diffFile = ciDiffFile(scanId, run.id, attempt);
    const file = path.resolve("reports", "scans", `${scanId}.${run.id}.${attempt}.advisories.json`);
    if (!refresh) {
      const saved: CiAdvisoryEvidence | null = await readFile(file, "utf8").then(contents => JSON.parse(contents)).catch(() => null);
      if (saved?.status === "complete" && saved.runId === run.id && saved.attempt === attempt && saved.commit === commit &&
        saved.hasDiff && await access(diffFile).then(() => true, () => false)) return saved;
    }
    const binding = { runId: String(run.id), attempt: String(attempt), commit, baselineDigest: digest, name: run.name,
      ...(run.workspace ? { workspace: run.workspace } : {}) };
    const locks = await Promise.allSettled([
      installedLockfile(run, { ...binding, phase: "baseline" }),
      installedLockfile(run, { ...binding, phase: "upgrade", version: run.to }),
    ]);
    const [before, after] = locks;
    if (before.status === "rejected") throw before.reason;
    if (after.status === "rejected") throw after.reason;
    const beforeText = before.value.text.replace(/^\uFEFF/, "");
    const afterText = after.value.text.replace(/^\uFEFF/, "");
    const baseline = await scanNpmLockText(beforeText, target);
    const upgraded = await scanNpmLockText(afterText, target);
    const comparison = compareUpgradeAdvisories(baseline, upgraded);
    const oldLock: unknown = JSON.parse(beforeText);
    const newLock: unknown = JSON.parse(afterText);
    const oldPackages = parseNpmLock(oldLock);
    const newPackages = parseNpmLock(newLock);
    const beforeScope = installedDependencyScope(oldLock, run.name, run.workspace);
    const afterScope = installedDependencyScope(newLock, run.name, run.workspace);
    const outside = beforeScope && afterScope ? dependencyDiff(
      oldPackages.filter(pkg => !beforeScope.has(pkg.path) && !afterScope.has(pkg.path)),
      newPackages.filter(pkg => !beforeScope.has(pkg.path) && !afterScope.has(pkg.path)),
    ).split("\n").filter(line => /^[+~-] /.test(line)) : undefined;
    const evidence: CiAdvisoryEvidence = { ...comparison, runId: run.id, attempt, commit,
      from: before.value.version, to: after.value.version, hasDiff: true,
      lockfiles: { before: createHash("sha256").update(before.value.text).digest("hex"),
        after: createHash("sha256").update(after.value.text).digest("hex") },
      outsideDependencyScope: outside && { count: outside.length, examples: outside.slice(0, 20) },
      transitiveFinding: run.findingPath ? transitiveAdvisoryResult(baseline, run.findingPath, comparison) : undefined };
    const temporary = file + "." + randomUUID();
    const temporaryDiff = diffFile + "." + randomUUID();
    try {
      await writeFile(temporaryDiff, dependencyDiff(oldPackages, newPackages), { flag: "wx" });
      await writeFile(temporary, JSON.stringify(evidence), { flag: "wx" });
      await rename(temporaryDiff, diffFile);
      await rename(temporary, file);
    } finally {
      await unlink(temporaryDiff).catch(() => undefined);
      await unlink(temporary).catch(() => undefined);
    }
    return evidence;
  })();
  checking.set(key, operation);
  try { return await operation; } finally { checking.delete(key); }
}
