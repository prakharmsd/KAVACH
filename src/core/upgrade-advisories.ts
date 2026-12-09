import { createHash } from "node:crypto";
import type { AuditReport } from "./types.ts";

interface AdvisoryChange {
  name: string;
  id: string;
  before: string[];
  after: string[];
}

export type AdvisoryComparison = {
  status: "complete";
  source?: string;
  cleared: AdvisoryChange[];
  remaining: AdvisoryChange[];
  introduced: AdvisoryChange[];
} | { status: "incomplete"; reason: string };

function findings(report: AuditReport) {
  const index = new Map<string, { name: string; id: string; versions: Set<string> }>();
  for (const finding of report.findings) {
    const { name, version } = finding.package;
    for (const { id } of finding.vulnerabilities) {
      const key = JSON.stringify([name, id]);
      const entry = index.get(key) ?? { name, id, versions: new Set<string>() };
      entry.versions.add(version);
      index.set(key, entry);
    }
  }
  return index;
}

export function compareUpgradeAdvisories(before: AuditReport, after: AuditReport): AdvisoryComparison {
  if (before.status === "incomplete" || after.status === "incomplete") {
    return { status: "incomplete", reason: "Advisory lookup was incomplete for one or both lockfiles. Retry when the advisory provider is available." };
  }
  if (!before.dataSource || before.dataSource !== after.dataSource) {
    return { status: "incomplete", reason: "The two lockfiles need complete results from the same advisory source." };
  }
  const baseline = findings(before);
  const upgraded = findings(after);
  const comparison: Extract<AdvisoryComparison, { status: "complete" }> = {
    status: "complete", source: before.dataSource, cleared: [], remaining: [], introduced: [],
  };
  for (const [key, old] of baseline) {
    const next = upgraded.get(key);
    comparison[next ? "remaining" : "cleared"].push({
      name: old.name, id: old.id, before: [...old.versions].sort(), after: next ? [...next.versions].sort() : [],
    });
  }
  for (const [key, next] of upgraded) {
    if (!baseline.has(key)) comparison.introduced.push({ name: next.name, id: next.id, before: [], after: [...next.versions].sort() });
  }
  return comparison;
}

export interface LockfileEvidence {
  runId: string;
  attempt: string;
  commit: string;
  phase: "baseline" | "upgrade";
  baselineDigest: string;
  name: string;
  version?: string;
}

export function verifiedLockfile(metadata: Record<string, unknown>, text: string, expected: LockfileEvidence): string {
  if (!Object.entries(expected).every(([key, value]) => metadata[key] === value)) {
    throw new Error("The lockfile evidence does not match the selected GitHub Actions run and upgrade.");
  }
  const digest = createHash("sha256").update(text).digest("hex");
  if (metadata.digest !== digest) throw new Error("The downloaded lockfile fingerprint does not match the trial evidence.");
  if (expected.phase === "baseline") {
    const original = text.replace(/^\uFEFF/, "");
    const lf = original.replace(/\r\n/g, "\n");
    const matches = [original, lf, lf.replace(/\n/g, "\r\n")].some(candidate =>
      createHash("sha256").update(candidate).digest("hex") === expected.baselineDigest);
    if (!matches) throw new Error("The baseline lockfile differs from the original scan.");
  }
  const lock = JSON.parse(text.replace(/^\uFEFF/, "")) as { packages?: Record<string, { version?: string }> };
  const version = lock.packages?.["node_modules/" + expected.name]?.version;
  if (!version || metadata.version !== version) throw new Error("The lockfile does not contain the reported dependency version.");
  return version;
}
