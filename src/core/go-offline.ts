import { readFile } from "node:fs/promises";
import path from "node:path";
import semver from "semver";
import { parseGoSum } from "./go-sum.ts";
import { buildAuditReport, buildIncompleteReport } from "./report.ts";
import type { OsvVulnerability } from "./types.ts";

type Affected = NonNullable<OsvVulnerability["affected"]>[number];

export function affectedVersion(version: string, affected: Affected): boolean {
  const current = semver.valid(version);
  if (!current) throw new Error("Unsupported Go version " + version);
  if (affected.versions?.some(v => semver.valid(v) === current)) return true;
  if (!affected.ranges?.length && !affected.versions?.length) throw new Error("Missing affected versions");
  for (const range of affected.ranges ?? []) {
    if (range.type !== "SEMVER" || !range.events?.length) throw new Error("Unsupported advisory range");
    let active = false;
    for (const event of range.events) {
      const pairs = Object.entries(event);
      if (pairs.length !== 1) throw new Error("Invalid range event");
      const [kind, value] = pairs[0];
      if (kind === "introduced" && value === "0") { active = true; continue; }
      if (!semver.valid(value)) throw new Error("Unsupported range boundary");
      const cmp = semver.compare(current, value);
      if (kind === "introduced") active = cmp >= 0;
      else if (["fixed", "limit", "last_affected"].includes(kind)) {
        if (active && (cmp < 0 || (cmp === 0 && kind === "last_affected"))) return true;
        active = false;
      } else throw new Error("Unknown range event");
    }
    if (active) return true;
  }
  return false;
}

export async function offlineGo(text: string, target: string) {
  const source = "OSV Go offline archive (go.sum may include retained versions)";
  let count = 0;
  try {
    const packages = parseGoSum(text);
    count = packages.length;
    const db = JSON.parse(await readFile(path.join(process.cwd(), "reports", "go-offline.json"), "utf8")) as {
      schema: number; published: string; modules: Record<string, OsvVulnerability[]>;
    };
    const age = Date.now() - Date.parse(db.published);
    if (db.schema !== 1 || !Number.isFinite(age) || age < 0 || !Object.keys(db.modules).length) throw new Error("Invalid Go snapshot");
    const findings = packages.map(pkg => {
      const records = Object.hasOwn(db.modules, pkg.name) ? db.modules[pkg.name] : [];
      const matched = records.filter(r => r.affected?.some(a => a.package?.name === pkg.name && affectedVersion(pkg.version, a)));
      return { package: pkg, vulnerabilities: [...new Map(matched.map(r => [r.id, r])).values()] };
    });
    const report = buildAuditReport(target, findings, undefined, source, db.published);
    if (age > 7 * 86400000) {
      report.status = "incomplete";
      report.error = "Go archive is over seven days old. Refresh with npm run db:go.";
    }
    return report;
  } catch (err) {
    return buildIncompleteReport(target, count, "Offline lookup failed. Run npm run db:go. " + String(err), undefined, source, undefined, "Go");
  }
}
