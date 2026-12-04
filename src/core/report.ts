import type { PackageVulnerabilities } from "./osv.ts";
import type { AuditReport } from "./types.ts";

export function buildAuditReport(
  targetName: string,
  packages: PackageVulnerabilities[],
  generatedAt = new Date().toISOString(),
  dataSource = "OSV.dev",
): AuditReport {
  const findings = packages.filter((item) => item.vulnerabilities.length > 0);
  return {
    schemaVersion: 1,
    generatedAt,
    target: { name: targetName },
    dataSource,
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
): AuditReport {
  return {
    schemaVersion: 1,
    generatedAt,
    target: { name: targetName },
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
): string[] {
  const affectedPackages = packageName
    ? (vulnerability.affected ?? []).filter(
        (affected) => affected.package?.ecosystem === "npm" && affected.package.name === packageName,
      )
    : vulnerability.affected ?? [];
  const versions = affectedPackages.flatMap((affected) =>
    (affected.ranges ?? []).flatMap((range) =>
      (range.events ?? []).flatMap((event) => (event.fixed ? [event.fixed] : [])),
    ),
  );
  return [...new Set(versions)];
}
