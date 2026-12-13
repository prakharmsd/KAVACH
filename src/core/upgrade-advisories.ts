import { createHash } from "node:crypto";
import { workspaceDependencyLocation } from "./npm-lock.ts";
import type { AuditReport } from "./types.ts";

interface AdvisoryChange {
  name: string;
  id: string;
  before: string[];
  after: string[];
  relationship?: "direct" | "transitive" | "mixed";
}

export type AdvisoryComparison = {
  status: "complete";
  source?: string;
  cleared: AdvisoryChange[];
  remaining: AdvisoryChange[];
  introduced: AdvisoryChange[];
} | { status: "incomplete"; reason: string };

function findings(report: AuditReport) {
  const index = new Map<string, { name: string; id: string; versions: Set<string>; relationships: Set<"direct" | "transitive"> }>();
  for (const finding of report.findings) {
    const { name, version } = finding.package;
    for (const { id } of finding.vulnerabilities) {
      const key = JSON.stringify([name, id]);
      const entry = index.get(key) ?? { name, id, versions: new Set<string>(), relationships: new Set<"direct" | "transitive">() };
      entry.versions.add(version);
      const relationship = report.npmGuidance?.[finding.package.path]?.relationship;
      if (relationship) entry.relationships.add(relationship);
      index.set(key, entry);
    }
  }
  return index;
}

function knownRelationship(before: Iterable<"direct" | "transitive">, after: Iterable<"direct" | "transitive"> = []) {
  const found = [...new Set([...before, ...after])];
  const relationship = found.length > 1 ? "mixed" as const : found[0];
  return relationship ? { relationship } : {};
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
      ...knownRelationship(old.relationships, next?.relationships),
    });
  }
  for (const [key, next] of upgraded) {
    if (!baseline.has(key)) comparison.introduced.push({
      name: next.name, id: next.id, before: [], after: [...next.versions].sort(), ...knownRelationship(next.relationships),
    });
  }
  return comparison;
}

export function transitiveAdvisoryResult(before: AuditReport, findingPath: string, comparison: AdvisoryComparison) {
  const finding = before.findings.find(item => item.package.path === findingPath);
  const packageName = finding?.package.name ?? findingPath;
  const advisoryIds = [...new Set(finding?.vulnerabilities.map(item => item.id))];
  const status = comparison.status !== "complete" || !advisoryIds.length ? "unverified" :
    advisoryIds.every(id => comparison.cleared.some(item => item.name === packageName && item.id === id)) ? "cleared" : "remaining";
  return { packageName, advisoryIds, status } as const;
}

export interface LockfileEvidence {
  runId: string;
  attempt: string;
  commit: string;
  phase: "baseline" | "upgrade";
  baselineDigest: string;
  name: string;
  version?: string;
  workspace?: string;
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
  const location = lock.packages && workspaceDependencyLocation(lock.packages, expected.name, expected.workspace);
  const version = location ? lock.packages?.[location]?.version : undefined;
  if (!version || metadata.version !== version) throw new Error("The lockfile does not contain the reported dependency version.");
  if (expected.workspace && metadata.location !== location) throw new Error("The evidence points to a different workspace dependency location.");
  return version;
}
