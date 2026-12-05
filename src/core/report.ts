import type { PackageVulnerabilities } from "./osv.ts";
import type { AuditReport } from "./types.ts";
import type { PackageEcosystem } from "./npm-lock.ts";
import semver from "semver";

export function buildAuditReport(
  targetName: string,
  packages: PackageVulnerabilities[],
  generatedAt = new Date().toISOString(),
  dataSource = "OSV.dev",
  cacheUpdatedAt?: string,
): AuditReport {
  const findings = packages.filter((item) => item.vulnerabilities.length > 0);
  return {
    schemaVersion: 1,
    generatedAt,
    target: { name: targetName },
    ecosystem: packages[0]?.package.ecosystem ?? "npm",
    dataSource,
    cacheUpdatedAt,
    status: findings.length > 0 ? "findings" : "clean",
    packagesScanned: packages.length,
    vulnerablePackages: findings.length,
    findings,
  };
}

export function buildIncompleteReport(
  targetName: string,
  packageCount: number,
  error: string,
  generatedAt = new Date().toISOString(),
  dataSource?: string,
  providerErrors?: string[],
  ecosystem: PackageEcosystem = "npm",
): AuditReport {
  return {
    schemaVersion: 1,
    generatedAt,
    target: { name: targetName },
    ecosystem,
    dataSource,
    status: "incomplete",
    packagesScanned: packageCount,
    vulnerablePackages: 0,
    findings: [],
    error,
    providerErrors,
  };
}

export function fixedVersionsFor(
  vulnerability: NonNullable<AuditReport["findings"][number]["vulnerabilities"][number]>,
  packageName?: string,
  installedVersion?: string,
  ecosystem = "npm",
): string[] {
  const affectedPackages = packageName
    ? (vulnerability.affected ?? []).filter(
        (affected) => affected.package?.ecosystem === ecosystem && affected.package.name === packageName,
      )
    : vulnerability.affected ?? [];
  const versions = affectedPackages.flatMap((affected) =>
    (affected.ranges ?? []).flatMap((range) =>
      (range.events ?? []).flatMap((event) => (event.fixed ? [event.fixed] : [])),
    ),
  );
  const uniqueVersions = [...new Set(versions)];
  if (ecosystem === "PyPI") return uniqueVersions;
  const installed = installedVersion ? semver.valid(installedVersion) : null;
  if (!installed) return uniqueVersions;

  const validFixes = uniqueVersions.filter((version) => semver.valid(version));
  const sameMajorFixes = validFixes.filter((version) => semver.major(version) === semver.major(installed));
  const candidates = sameMajorFixes.length > 0 ? sameMajorFixes : validFixes;
  return candidates.sort((left, right) => semver.compare(left, right)).slice(0, 1);
}
