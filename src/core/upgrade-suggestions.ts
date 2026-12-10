import semver from "semver";
import { fixedVersionsFor } from "./report.ts";
import type { PackageScan } from "./types.ts";
import type { StoredScanRecord } from "./scan-history.ts";

export interface UpgradeChoice { name: string; to: string }
export interface DependencyStep { name: string; version?: string }
export interface FindingGuidance {
  relationship: "direct" | "transitive";
  parents: string[];
  registryParents?: Record<string, string>;
  chains?: DependencyStep[][];
}

export interface ParentTrialQuery { finding?: string | string[]; parent?: string | string[]; target?: string | string[] }

type ParentTrialScan = Pick<StoredScanRecord, "fileName" | "lockDigest" | "directPackages"> & {
  report: Pick<StoredScanRecord["report"], "npmGuidance">;
};

export function parentTrialChoice(scan: ParentTrialScan, { finding, parent, target }: ParentTrialQuery): UpgradeChoice | undefined {
  if (scan.fileName !== "package-lock.json" || !/^[a-f0-9]{64}$/.test(scan.lockDigest ?? "") ||
    typeof finding !== "string" || typeof parent !== "string" || typeof target !== "string" ||
    !scan.directPackages?.includes(parent) || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(parent) ||
    semver.valid(target) !== target) return undefined;
  const reports = scan.report.npmGuidance;
  const guidance = reports && Object.hasOwn(reports, finding) ? reports[finding] : undefined;
  const pins = guidance?.relationship === "transitive" ? guidance.registryParents : undefined;
  const installed = pins && Object.hasOwn(pins, parent) ? pins[parent] : undefined;
  return installed && semver.valid(installed) && semver.compare(target, installed) > 0 ? { name: parent, to: target } : undefined;
}

export function npmFixCandidates(finding: PackageScan) {
  const { name, version } = finding.package;
  if (!semver.valid(version)) return [];
  const candidates = new Map<string, Set<string>>();
  for (const advisory of finding.vulnerabilities) {
    for (const fix of fixedVersionsFor(advisory, name, undefined, "npm")) {
      if (!semver.valid(fix) || semver.compare(fix, version) <= 0) continue;
      const ids = candidates.get(fix) ?? new Set<string>();
      ids.add(advisory.id);
      candidates.set(fix, ids);
    }
  }
  return [...candidates].sort(([a], [b]) => semver.compare(a, b)).map(([version, ids]) => ({ version, advisories: [...ids] }));
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function parentScope(location: string) {
  return location.slice(0, Math.max(0, location.lastIndexOf("/node_modules/")));
}

function resolvedDependency(packages: Record<string, unknown>, from: string, name: string) {
  let scope = from;
  for (;;) {
    const candidate = `${scope ? scope + "/" : ""}node_modules/${name}`;
    if (Object.hasOwn(packages, candidate)) return candidate;
    if (!scope) return undefined;
    scope = parentScope(scope);
  }
}

function resolvedChain(start: string, finding: PackageScan["package"], next: Map<string, string>, packages: Record<string, unknown>) {
  const steps: DependencyStep[] = [];
  // A limited number of full paths is more useful than truncating a path and mislabeling its endpoints.
  for (let location: string | undefined = start; location && steps.length < 32; location = next.get(location)) {
    if (location === finding.path) return [...steps, { name: finding.name, version: finding.version }];
    const installed = record(packages[location]);
    const name = location.slice(location.lastIndexOf("node_modules/") + "node_modules/".length);
    steps.push({ name, version: typeof installed.version === "string" ? installed.version : undefined });
  }
  return undefined;
}

export function npmParentCandidates(installed: string, packument: unknown) {
  if (!semver.valid(installed)) return [];
  const versions = Object.keys(record(record(packument).versions)).filter(version =>
    semver.valid(version) === version && !version.includes("-") && semver.compare(version, installed) > 0);
  const currentMajor = semver.major(installed);
  const same = versions.filter(version => semver.major(version) === currentMajor).sort(semver.compare).at(-1);
  const latest = record(record(packument)["dist-tags"]).latest;
  return [
    ...(same ? [{ version: same, scope: "same major" }] : []),
    ...(typeof latest === "string" && latest !== same && versions.includes(latest) ? [{ version: latest, scope: "registry latest" }] : []),
  ];
}

export function npmFindingGuidance(lock: unknown, findings: PackageScan[]): Record<string, FindingGuidance> | undefined {
  const packages = record(record(lock).packages);
  if (!Object.hasOwn(packages, "") || !findings.length) return undefined;
  const names = (entry: unknown, fields: string[]) => fields.flatMap(field => Object.keys(record(record(entry)[field])));
  const direct = new Map(names(packages[""], ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"])
    .map(name => [`node_modules/${name}`, name]));
  const publicPins = new Map<string, string>();
  for (const [location, name] of direct) {
    const entry = record(packages[location]);
    if (typeof entry.version === "string" && semver.valid(entry.version) &&
      (entry.name === undefined || entry.name === name) && typeof entry.resolved === "string" &&
      entry.resolved.startsWith(`https://registry.npmjs.org/${name}/-/`)) publicPins.set(name, entry.version);
  }
  const incoming = new Map<string, string[]>();
  let edges = 0;
  for (const [location, entry] of Object.entries(packages)) {
    if (!location.startsWith("node_modules/")) continue;
    const dependencies = new Set(names(entry, ["dependencies", "optionalDependencies"]));
    for (const name of new Set([...dependencies, ...names(entry, ["peerDependencies"])])) {
      if (++edges > 100_000) break;
      const candidate = resolvedDependency(packages, dependencies.has(name) ? location : parentScope(location), name);
      if (!candidate) continue;
      const parents = incoming.get(candidate) ?? [];
      parents.push(location);
      incoming.set(candidate, parents);
    }
    if (edges > 100_000) break;
  }
  let visits = 0;
  return Object.fromEntries(findings.map(({ package: pkg }) => {
    if (direct.has(pkg.path)) return [pkg.path, { relationship: "direct", parents: [] } satisfies FindingGuidance];
    const parents = new Map<string, string>();
    const queue = [pkg.path];
    const visited = new Set(queue);
    const next = new Map<string, string>();
    for (let index = 0; index < queue.length && visits < 100_000; index++) {
      for (const parent of incoming.get(queue[index]) ?? []) {
        if (++visits > 100_000) break;
        const name = direct.get(parent);
        if (name) parents.set(name, parent);
        if (!visited.has(parent)) { visited.add(parent); next.set(parent, queue[index]); queue.push(parent); }
      }
    }
    const ordered = [...parents.keys()].sort();
    const chains = ordered.slice(0, 8).flatMap(name => {
      const chain = resolvedChain(parents.get(name)!, pkg, next, packages);
      return chain ? [chain] : [];
    });
    const registryParents = Object.fromEntries(ordered.filter(name => publicPins.has(name)).slice(0, 8).map(name => [name, publicPins.get(name)!]));
    return [pkg.path, { relationship: "transitive", parents: ordered,
      ...(chains.length ? { chains } : {}),
      ...(Object.keys(registryParents).length ? { registryParents } : {}) } satisfies FindingGuidance];
  }));
}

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
