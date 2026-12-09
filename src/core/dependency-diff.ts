import type { NpmLockedPackage } from "./npm-lock.ts";

function singleLine(value: string) {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ");
}

export function dependencyDiff(before: NpmLockedPackage[], after: NpmLockedPackage[]) {
  const baseline = new Map(before.map(pkg => [pkg.path, pkg]));
  const upgraded = new Map(after.map(pkg => [pkg.path, pkg]));
  const changes: string[] = [];
  for (const location of [...new Set([...baseline.keys(), ...upgraded.keys()])].sort()) {
    const old = baseline.get(location);
    const next = upgraded.get(location);
    if (old?.name === next?.name && old?.version === next?.version) continue;
    if (old && next && old.name === next.name) {
      changes.push(`~ ${singleLine(old.name)} ${singleLine(old.version)} → ${singleLine(next.version)} (${singleLine(location)})`);
      continue;
    }
    if (old) changes.push(`- ${singleLine(old.name)} ${singleLine(old.version)} (${singleLine(location)})`);
    if (next) changes.push(`+ ${singleLine(next.name)} ${singleLine(next.version)} (${singleLine(location)})`);
  }
  return ["KAVACH dependency diff", "Resolved npm package versions and install locations", "",
    ...(changes.length ? changes : ["No resolved package changes."]), ""].join("\n");
}
