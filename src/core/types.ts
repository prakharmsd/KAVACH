import type { NpmLockedPackage, PackageEcosystem } from "./npm-lock.ts";
import type { FindingGuidance } from "./upgrade-suggestions.ts";

export interface OsvAffectedRange {
  type?: string;
  events?: Array<{ introduced?: string; fixed?: string; last_affected?: string }>;
}

export interface OsvVulnerability {
  id: string;
  summary?: string;
  details?: string;
  aliases?: string[];
  modified?: string;
  published?: string;
  database_specific?: { severity?: string };
  severity?: Array<{ type?: string; score?: string }>;
  affected?: Array<{
    package?: { name?: string; ecosystem?: string };
    ranges?: OsvAffectedRange[];
    versions?: string[];
  }>;
  references?: Array<{ type?: string; url?: string }>;
}

export interface PackageScan {
  package: NpmLockedPackage;
  vulnerabilities: OsvVulnerability[];
}

export type ScanStatus = "clean" | "findings" | "incomplete";

export interface AuditReport {
  schemaVersion: 1;
  generatedAt: string;
  target: { name: string };
  ecosystem?: PackageEcosystem;
  dataSource?: string;
  status: ScanStatus;
  packagesScanned: number;
  vulnerablePackages: number;
  findings: PackageScan[];
  npmGuidance?: Record<string, FindingGuidance>;
  error?: string;
  providerErrors?: string[];
  cacheUpdatedAt?: string;
}
