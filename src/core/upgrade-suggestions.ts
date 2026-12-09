import semver from "semver";
import { fixedVersionsFor } from "./report.ts";
import type { PackageScan } from "./types.ts";

export interface UpgradeChoice { name: string; to: string }

export function upgradeSuggestions(findings: PackageScan[], direct?: string[]): UpgradeChoice[] {
  const roots = new Map(findings.filter(f => f.package.path === "node_modules/" + f.package.name).map(f => [f.package.name, f]));
  return (direct ?? [...roots.keys()]).map(name => {
    const entry = roots.get(name);
    const fixes = entry?.vulnerabilities.map(v => fixedVersionsFor(v, name, entry.package.version)[0]) ?? [];
    const to = entry && semver.valid(entry.package.version) && fixes.length && fixes.every(f => semver.valid(f) && semver.compare(f, entry.package.version) > 0)
      ? fixes.sort((left,right) => semver.compare(right,left))[0] : "";
    return { name, to };
  }).sort((a,b) => Number(Boolean(b.to)) - Number(Boolean(a.to)) || a.name.localeCompare(b.name));
}
