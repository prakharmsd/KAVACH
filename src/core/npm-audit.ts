import semver from "semver";
import type { NpmLockedPackage } from "./npm-lock.ts";
import type { OsvVulnerability } from "./types.ts";
import type { PackageVulnerabilities } from "./osv.ts";

interface NpmBulkAdvisory {
  id?: number | string;
  url?: string;
  title?: string;
  severity?: string;
  vulnerable_versions?: string;
  cwe?: string[];
  cvss?: { score?: number; vectorString?: string };
}

export interface NpmAuditClientOptions {
  fetcher?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

const DEFAULT_ENDPOINT = "https://registry.npmjs.org/-/npm/v1/security/advisories/bulk";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeAdvisory(value: unknown): NpmBulkAdvisory | undefined {
  if (!isRecord(value) || typeof value.vulnerable_versions !== "string") return undefined;
  return {
    id: typeof value.id === "number" || typeof value.id === "string" ? value.id : undefined,
    url: typeof value.url === "string" ? value.url : undefined,
    title: typeof value.title === "string" ? value.title : undefined,
    severity: typeof value.severity === "string" ? value.severity : undefined,
    vulnerable_versions: value.vulnerable_versions,
    cwe: Array.isArray(value.cwe) ? value.cwe.filter((item): item is string => typeof item === "string") : undefined,
    cvss: isRecord(value.cvss)
      ? {
          score: typeof value.cvss.score === "number" ? value.cvss.score : undefined,
          vectorString: typeof value.cvss.vectorString === "string" ? value.cvss.vectorString : undefined,
        }
      : undefined,
  };
}

function advisoryId(advisory: NpmBulkAdvisory): string {
  const ghsa = advisory.url?.match(/GHSA-[a-z0-9-]+/i)?.[0];
  return ghsa ?? `NPM-${advisory.id ?? "UNKNOWN"}`;
}

function toVulnerability(
  packageName: string,
  version: string,
  advisory: NpmBulkAdvisory,
): OsvVulnerability {
  return {
    id: advisoryId(advisory),
    summary: advisory.title ?? "Npm security advisory",
    details: `Affected versions: ${advisory.vulnerable_versions}`,
    database_specific: advisory.severity ? { severity: advisory.severity } : undefined,
    severity: advisory.cvss?.vectorString
      ? [{ type: "CVSS_V3", score: advisory.cvss.vectorString }]
      : undefined,
    affected: [{
      package: { name: packageName, ecosystem: "npm" },
      versions: [version],
    }],
    references: advisory.url ? [{ type: "WEB", url: advisory.url }] : undefined,
  };
}

/** Queries npm's bulk advisory service with package names and exact versions. */
export async function scanNpmRegistryPackages(
  packages: NpmLockedPackage[],
  options: NpmAuditClientOptions = {},
): Promise<PackageVulnerabilities[]> {
  const fetcher = options.fetcher ?? fetch;
  const endpoint = options.endpoint ?? DEFAULT_ENDPOINT;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const versionsByName = new Map<string, Set<string>>();
  for (const pkg of packages) {
    if (!semver.valid(pkg.version)) continue;
    const versions = versionsByName.get(pkg.name) ?? new Set<string>();
    versions.add(pkg.version);
    versionsByName.set(pkg.name, versions);
  }
  if (versionsByName.size === 0) {
    throw new Error("npm Registry fallback has no valid npm package versions to query");
  }

  const requestBody = Object.fromEntries(
    [...versionsByName].map(([name, versions]) => [name, [...versions]]),
  );
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`npm Registry advisory query failed with HTTP ${response.status}`);

  const responseBody: unknown = await response.json();
  if (!isRecord(responseBody)) throw new Error("npm Registry returned an unexpected advisory response");

  return packages.map((pkg) => {
    const rawAdvisories = responseBody[pkg.name];
    const advisories: NpmBulkAdvisory[] = Array.isArray(rawAdvisories)
      ? rawAdvisories.map((item: unknown) => normalizeAdvisory(item)).filter((item): item is NpmBulkAdvisory => item !== undefined)
      : [];
    const vulnerabilities = semver.valid(pkg.version)
      ? advisories
          .filter((advisory) => {
            try {
              return semver.satisfies(pkg.version, advisory.vulnerable_versions ?? "");
            } catch {
              return false;
            }
          })
          .map((advisory) => toVulnerability(pkg.name, pkg.version, advisory))
      : [];
    return { package: pkg, vulnerabilities };
  });
}
