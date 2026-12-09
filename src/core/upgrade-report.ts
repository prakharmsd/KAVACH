import type { AdvisoryComparison } from "./upgrade-advisories.ts";
import type { UpgradeVerdict } from "./upgrade-verdict.ts";

export interface UpgradeReport {
  project: string;
  dependency: string;
  from?: string;
  to: string;
  targetVerified?: boolean;
  verdict: UpgradeVerdict;
  commit?: string;
  attempt?: number;
  runUrl?: string;
  duration?: string | null;
  checks: { phase: string; name: string; result: string }[];
  advisories?: AdvisoryComparison;
  advisoryNote?: string;
  localEvidence?: string;
  localDiff?: string;
}

function text(value: string) {
  return value.replace(/[\r\n\t]+/g, " ").replace(/[\u0000-\u001f\u007f]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/[\\`*_{}\[\]|~]/g, "\\$&");
}

export function formatUpgradeReport(report: UpgradeReport): string {
  const lines = [
    "# KAVACH upgrade report", "",
    `**Project** · ${text(report.project)}`,
    `**Dependency** · ${text(report.dependency)}`,
    `**Upgrade** · ${report.from ? text(report.from) : "Baseline version unavailable"} → ${text(report.to)}${report.targetVerified === false ? " (requested target; resolution unverified)" : ""}`, "",
    "## Verdict", "",
    `**${text(report.verdict.title)}**`, "", text(report.verdict.reason),
  ];
  if (report.verdict.coverage) lines.push("", text(report.verdict.coverage));
  lines.push("", "## Verification checks", "");
  if (report.duration) lines.push(`CI duration · ${text(report.duration)}`, "");
  if (report.checks.length) {
    lines.push("| Phase | Check | Result |", "| --- | --- | --- |",
      ...report.checks.map(check => `| ${text(check.phase)} | ${text(check.name)} | ${text(check.result)} |`));
  } else {
    lines.push("No check results were recorded.");
  }
  lines.push("", "## Advisory comparison", "");
  const comparison = report.advisories;
  if (comparison?.status === "complete") {
    if (comparison.source) lines.push(`Source · ${text(comparison.source)}`, "");
    for (const [title, findings] of [
      ["Cleared", comparison.cleared], ["Still present", comparison.remaining], ["Newly matched", comparison.introduced],
    ] as const) {
      lines.push(`### ${title} (${findings.length})`, "");
      for (const finding of findings) {
        lines.push(`- ${text(finding.name)} · ${text(finding.id)} · ${text(finding.before.join(", ") || "None")} → ${text(finding.after.join(", ") || "None")}`);
      }
      if (findings.length) lines.push("");
    }
  } else {
    lines.push("Advisory clearance is unverified.");
    const note = comparison?.reason ?? report.advisoryNote;
    if (note) lines.push("", text(note));
    lines.push("");
  }
  lines.push("## Evidence", "");
  if (report.commit && /^[a-f\d]{40}$/i.test(report.commit)) lines.push(`- Commit · ${report.commit}`);
  else lines.push("- Commit unavailable for this trial.");
  if (report.attempt) lines.push(`- CI attempt · ${report.attempt}`);
  if (report.runUrl && /^https:\/\/github\.com\/[a-z\d-]+\/[a-z\d._-]+\/actions\/runs\/\d+$/i.test(report.runUrl)) {
    lines.push(`- [GitHub Actions run and logs](${report.runUrl})`);
  }
  if (report.localEvidence) lines.push(`- Local evidence · ${text(report.localEvidence)}`);
  if (report.localDiff) lines.push(`- Local proposal diff · ${text(report.localDiff)}`);
  return lines.join("\n").trimEnd() + "\n";
}
