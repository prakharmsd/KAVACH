import { createHash } from "node:crypto";
import { compareDeployments } from "./deployed-smoke.ts";
import { parseBunLock } from "./modern-js-locks.ts";
import { parsePnpmLock } from "./pnpm-lock.ts";
import { isPylockFileName } from "./folder-scan.ts";
import { parsePylock } from "./pylock.ts";
import { parsePythonIndexLock } from "./python-index-lock.ts";
import { normalizePythonName } from "./python-requirements.ts";
import { MAX_LOCKFILE_BYTES, MAX_LOCKED_PACKAGES, scanDependencyFileText } from "./upload-scan.ts";
import { compareUpgradeAdvisories } from "./upgrade-advisories.ts";

export function lockedVersions(fileName: string, text: string, name: string): string[] {
  if (Buffer.byteLength(text) > MAX_LOCKFILE_BYTES) throw new Error("Lockfile exceeds the maximum size");
  let packages;
  const format = isPylockFileName(fileName) ? "pylock.toml" : fileName;
  switch (format) {
    case "pnpm-lock.yaml": packages = parsePnpmLock(text, MAX_LOCKED_PACKAGES).packages; break;
    case "bun.lock": packages = parseBunLock(text, MAX_LOCKED_PACKAGES).packages; break;
    case "uv.lock":
    case "poetry.lock": packages = parsePythonIndexLock(format, text, MAX_LOCKED_PACKAGES).packages; break;
    case "pylock.toml": packages = parsePylock(text, MAX_LOCKED_PACKAGES).packages; break;
    default: throw new Error("Choose matching pnpm, Bun text, uv, Poetry, or pylock.toml files");
  }
  const target = packages.some(pkg => pkg.ecosystem === "PyPI") ? normalizePythonName(name) : name;
  return [...new Set(packages.filter(pkg => pkg.name === target).map(pkg => pkg.version))].sort();
}

interface PairedTrial {
  fileName: string;
  name: string;
  expectedVersion: string;
  baseline: string;
  candidate: string;
  baselineUrl: string;
  candidateUrl: string;
  marker: string;
}

export async function verifyPairedUpgrade(input: PairedTrial, {
  request = fetch, scan = scanDependencyFileText,
}: { request?: typeof fetch; scan?: typeof scanDependencyFileText } = {}) {
  const baselineVersions = lockedVersions(input.fileName, input.baseline, input.name);
  const candidateVersions = lockedVersions(input.fileName, input.candidate, input.name);
  if (!baselineVersions.length || candidateVersions.length !== 1 ||
    candidateVersions[0] !== input.expectedVersion || baselineVersions.includes(input.expectedVersion)) {
    throw new Error("The target must change from a locked baseline version to one exact candidate version");
  }

  const runtime = await compareDeployments(input.baselineUrl, input.candidateUrl, input.marker, request);
  const before = await scan(input.fileName, input.baseline, "Paired trial baseline");
  const after = await scan(input.fileName, input.candidate, "Paired trial candidate");
  const advisories = compareUpgradeAdvisories(before, after);
  const target = after.ecosystem === "PyPI" ? normalizePythonName(input.name) : input.name;
  let verdict: "checks-passed" | "regression" | "review-required" | "inconclusive" = "inconclusive";
  if (runtime.verdict === "regression") verdict = "regression";
  else if (runtime.verdict === "passed" && advisories.status === "complete") {
    verdict = advisories.introduced.length || advisories.remaining.some(item => item.name === target)
      ? "review-required" : "checks-passed";
  }
  return {
    schemaVersion: 1, verdict, format: input.fileName, name: target, baselineVersions, candidateVersions,
    lockfileDigests: {
      baseline: createHash("sha256").update(input.baseline).digest("hex"),
      candidate: createHash("sha256").update(input.candidate).digest("hex"),
    },
    runtime, advisories,
  };
}
