import { buildAuditReport, buildIncompleteReport } from "./report.ts";
import { scanNpmRegistryPackages } from "./npm-audit.ts";
import { scanOsvPackages, type OsvClientOptions } from "./osv.ts";
import type { NpmLockedPackage } from "./npm-lock.ts";
import type { AuditReport } from "./types.ts";
import { cacheAdvisories, lookupCachedAdvisories } from "./advisory-cache.ts";

export interface AdvisoryScanOptions extends OsvClientOptions {
  npmAuditFetcher?: typeof fetch;
  npmAuditEndpoint?: string;
  cacheFilePath?: string;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown scan error";
}

async function updateCache(findings: Awaited<ReturnType<typeof scanOsvPackages>>, source: string, filePath?: string): Promise<string | undefined> {
  try { return await cacheAdvisories(findings, source, filePath); } catch { return undefined; }
}

/** Use OSV first, then npm's bulk advisory service if OSV is unavailable. */
export async function scanWithAdvisoryFallback(
  packages: NpmLockedPackage[],
  targetName: string,
  options: AdvisoryScanOptions = {},
): Promise<AuditReport> {
  try {
    const findings = await scanOsvPackages(packages, options);
    const cacheUpdatedAt = await updateCache(findings, "OSV.dev", options.cacheFilePath);
    return buildAuditReport(targetName, findings, undefined, "OSV.dev", cacheUpdatedAt);
  } catch (osvError) {
    const nonNpmEcosystems = [...new Set(packages.map((pkg) => pkg.ecosystem ?? "npm").filter((ecosystem) => ecosystem !== "npm"))];
    const hasNonNpmPackage = nonNpmEcosystems.length > 0;
    const fallbackNote = `No non-OSV advisory fallback is configured for ${nonNpmEcosystems.join(", ")}.`;
    if (hasNonNpmPackage) {
      const osvMessage = errorText(osvError);
      const cached = await lookupCachedAdvisories(packages, options.cacheFilePath);
      if (cached) {
        const sources = cached.sources.join(", ") || "previous provider scan";
        const report = buildAuditReport(targetName, cached.packages, undefined,
          `Local advisory cache (from ${sources})`, cached.updatedAt);
        report.status = "incomplete";
        report.providerErrors = [
          `Online refresh failed; showing exact-version cached advisory data from ${cached.updatedAt}. Cached results may be stale, so this scan remains incomplete.`,
          `OSV.dev failed: ${osvMessage}`,
          fallbackNote,
        ];
        return report;
      }
      return buildIncompleteReport(targetName, packages.length, osvMessage, undefined, `OSV.dev (${nonNpmEcosystems.join(", ")})`, [
        `OSV.dev failed: ${osvMessage}`,
        fallbackNote,
      ], packages.find((pkg) => pkg.ecosystem && pkg.ecosystem !== "npm")?.ecosystem ?? "npm");
    }
    try {
      const findings = await scanNpmRegistryPackages(packages, {
        fetcher: options.npmAuditFetcher ?? options.fetcher,
        endpoint: options.npmAuditEndpoint,
        timeoutMs: options.timeoutMs,
      });
      const cacheUpdatedAt = await updateCache(findings, "npm Registry", options.cacheFilePath);
      return buildAuditReport(targetName, findings, undefined, "npm Registry (fallback)", cacheUpdatedAt);
    } catch (npmError) {
      const osvMessage = errorText(osvError);
      const npmMessage = errorText(npmError);
      const cached = await lookupCachedAdvisories(packages, options.cacheFilePath);
      if (cached) {
        const sources = cached.sources.join(", ") || "previous provider scan";
        const report = buildAuditReport(
          targetName, cached.packages, undefined, `Local advisory cache (from ${sources})`, cached.updatedAt,
        );
        report.status = "incomplete";
        report.providerErrors = [`Online refresh failed; showing exact-version cached advisory data from ${cached.updatedAt}. Cached results may be stale, so this scan remains incomplete.`,
          `OSV.dev failed: ${osvMessage}`, `npm Registry fallback failed: ${npmMessage}`];
        return report;
      }
      return buildIncompleteReport(
        targetName,
        packages.length,
        osvMessage,
        undefined,
        "OSV.dev + npm Registry",
        [`OSV.dev failed: ${osvMessage}`, `npm Registry fallback failed: ${npmMessage}`],
      );
    }
  }
}
