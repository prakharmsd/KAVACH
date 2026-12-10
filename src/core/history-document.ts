import type { HistoryReport } from "./local-history.ts";
import { fixedVersionsFor } from "./report.ts";

export interface ReportSection { title: string; lines: string[] }
export const historyExportFormats = ["pdf", "docx", "md", "json"] as const;
export type HistoryExportFormat = (typeof historyExportFormats)[number];

export function historyDocument(report: HistoryReport, diagnostics = true) {
  const sections: ReportSection[] = [];
  const audit = report.scan?.report;
  const observedAt = Date.parse(report.recordedAt);
  const savedAt = Number.isFinite(observedAt) ? new Date(observedAt).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "Unavailable";
  sections.push({ title: "Overview", lines: [
    `Project · ${report.project}`, `Report · ${report.kind}`, `Status · ${report.status}`, `Recorded · ${savedAt}`,
    ...(report.summary ? report.summary.split("\n") : []),
  ] });
  if (report.firstFailure) sections.push({ title: "First failed step", lines: [`${report.firstFailure.category} · ${report.firstFailure.step}`] });
  if (audit) {
    sections[0].lines.push(`Advisory source · ${audit.dataSource ?? "Unavailable"}`, ...(audit.error ? [audit.error] : []), ...(audit.providerErrors ?? []));
    sections.push({ title: "Advisory findings", lines: audit.findings.length ? audit.findings.flatMap(item => {
      const pkg = item.package;
      const ecosystem = pkg.ecosystem ?? audit.ecosystem ?? "npm";
      const guidance = audit.npmGuidance?.[pkg.path];
      const relationship = guidance ? ` · ${guidance.relationship}${guidance.parents.length ? ` through ${guidance.parents.join(", ")}` : ""}` : "";
      const chains = (guidance?.chains ?? []).map(chain => ["Project", ...chain.map(step => `${step.name}${step.version ? `@${step.version}` : ""}`)].join(" → "));
      return [`${pkg.name} ${pkg.version} · ${pkg.path}${relationship}`, ...chains, ...item.vulnerabilities.flatMap(advisory => {
        const versions = fixedVersionsFor(advisory, pkg.name, pkg.version, ecosystem);
        return [`${advisory.id} · ${advisory.summary ?? "Summary unavailable"}`,
          ...(versions.length ? [`Advisory-listed fixes · ${versions.join(", ")}`] : []),
          ...(diagnostics && advisory.details ? [advisory.details] : []),
          ...(diagnostics ? (advisory.references ?? []).flatMap(reference => reference.url ? [reference.url] : []) : [])];
      })];
    }) : [audit.status === "clean" ? "No known advisories matched this scan." : "No findings were recorded. Review the scan status and diagnostics."] });
  }
  if (report.checks.length) sections.push({ title: "Verification checks", lines: report.checks.flatMap(check => [
    `${check.result} · ${check.name}`, ...(diagnostics && check.diagnostic?.trim() ? [check.diagnostic.trim()] : []),
  ]) });
  for (const advisory of report.advisories ?? []) {
    const lines = advisory.status === "incomplete" ? [advisory.reason] : [
      ...(advisory.source ? [`Source · ${advisory.source}`] : []),
      ...([ ["Cleared", advisory.cleared], ["Remaining", advisory.remaining], ["Introduced", advisory.introduced] ] as const)
        .flatMap(([status, changes]) => changes.map(item => `${status} · ${item.name} · ${item.id} · ${item.before.join(", ") || "None"} → ${item.after.join(", ") || "None"}`)),
    ];
    sections.push({ title: advisory.attempt ? `Advisory comparison · Attempt ${advisory.attempt}` : "Advisory comparison", lines: lines.length ? lines : ["No advisory differences were recorded."] });
  }
  if (report.links?.length) sections.push({ title: "Evidence links", lines: report.links.map(link => `${link.label} · ${link.url}`) });
  return { title: report.title, sections };
}

function markdownLiteral(text: string) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[\\`*_{}\[\]()#+.!|~>-]/g, "\\$&").replace(/</g, "&lt;");
}

export function historyMarkdown(report: HistoryReport) {
  const document = historyDocument(report);
  return [`# ${markdownLiteral(document.title.replace(/[\r\n]/g, " "))}`, ...document.sections.map(section =>
    `## ${markdownLiteral(section.title)}\n\n${section.lines.map(line => markdownLiteral(line)).join("\n\n")}`), ""].join("\n\n");
}
