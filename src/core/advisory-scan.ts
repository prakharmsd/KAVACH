import { buildAuditReport, buildIncompleteReport } from "./report.ts";
import { scanNpmRegistryPackages } from "./npm-audit.ts";
import { scanOsvPackages, type OsvClientOptions } from "./osv.ts";
import type { NpmLockedPackage } from "./npm-lock.ts";
import type { AuditReport } from "./types.ts";

export interface AdvisoryScanOptions extends OsvClientOptions {
  npmAuditFetcher?: typeof fetch;
  npmAuditEndpoint?: string;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown scan error";
}

/** Use OSV first, then npm's bulk advisory service if OSV is unavailable. */
export async function scanWithAdvisoryFallback(
  packages: NpmLockedPackage[],
  targetName: string,
  options: AdvisoryScanOptions = {},
): Promise<AuditReport> {
  try {
    const findings = await scanOsvPackages(packages, options);
    return buildAuditReport(targetName, findings, undefined, "OSV.dev");
  } catch (osvError) {
    try {
      const findings = await scanNpmRegistryPackages(packages, {
        fetcher: options.npmAuditFetcher ?? options.fetcher,
        endpoint: options.npmAuditEndpoint,
        timeoutMs: options.timeoutMs,
      });
      return buildAuditReport(targetName, findings, undefined, "npm Registry (fallback)");
    } catch (npmError) {
      const osvMessage = errorText(osvError);
      const npmMessage = errorText(npmError);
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
