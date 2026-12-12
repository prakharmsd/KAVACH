import type { AdvisoryComparison } from "./upgrade-advisories.ts";

export function advisoryVerdict(requested: string, installed?: string, comparison?: AdvisoryComparison) {
  if (installed && installed !== requested) return "Installed version differs from target";
  if (!installed || comparison?.status !== "complete") return "Advisory fix unverified";
  if (comparison.remaining.length || comparison.introduced.length) return "Advisories need review";
  if (!comparison.cleared.length) return "No baseline advisories to clear";
  return comparison.cleared.length === 1 ? "Advisory cleared" : "Advisories cleared";
}

export type CheckPair = { name: string; before?: string; after?: string };

export function pairedChecks(planned: readonly string[], recorded: readonly CheckPair[], missing: string) {
  return planned.map(name => {
    const row = recorded.find(check => check.name === name);
    return { name, before: row?.before ?? missing, after: row?.after ?? missing };
  });
}
