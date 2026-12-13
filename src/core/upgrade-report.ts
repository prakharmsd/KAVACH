import type { AdvisoryComparison } from "./upgrade-advisories.ts";
import type { CiFramework } from "./ci-upgrade.ts";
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
  diffUrl?: string;
  dependencyDiff?: string;
  diffNote?: string;
  lockfiles?: { before: string; after: string };
  checkConfiguration?: { framework?: CiFramework; page?: string; ready?: string; click?: string; expected?: string; scripts?: string; apiPath?: string; apiExpected?: string };
}

export function formatUpgradeEvidence(report: UpgradeReport): string {
  const { localEvidence: _localEvidence, localDiff: _localDiff, diffUrl: _diffUrl, ...portable } = report;
  return JSON.stringify({ schemaVersion: 1, kind: "kavach-upgrade-evidence", report: portable }, null, 2) + "\n";
}

function safeDiffUrl(value: string | undefined) {
  if (!value || !URL.canParse(value) || /[\s()<>]/.test(value)) return false;
  const url = new URL(value);
  return (url.protocol === "http:" || url.protocol === "https:") && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    !url.username && !url.password && !url.hash && url.pathname === "/api/project-trials/diff";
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
  if (report.verdict.firstFailure) {
    const { category, step } = report.verdict.firstFailure;
    lines.push("", `**First failed step** · ${text(category)} · ${text(step)}`);
  }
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
        const relationship = finding.relationship === "mixed" ? "direct and transitive" : finding.relationship;
        lines.push(`- ${text(finding.name)} · ${text(finding.id)}${relationship ? ` · ${text(relationship)}` : ""} · ${text(finding.before.join(", ") || "None")} → ${text(finding.after.join(", ") || "None")}`);
      }
      if (findings.length) lines.push("");
    }
  } else {
    lines.push("Advisory clearance is unverified.");
    const note = comparison?.reason ?? report.advisoryNote;
    if (note) lines.push("", text(note));
    lines.push("");
  }
  lines.push("## Dependency diff", "");
  const diff = report.dependencyDiff?.trimEnd();
  if (diff) {
    const fence = "`".repeat((diff.match(/^[ \t]*`{3,}/gm) ?? []).reduce((length, run) => Math.max(length, run.trim().length + 1), 3));
    lines.push(fence + "text", diff, fence, "");
  } else lines.push(text(report.diffNote ?? "No dependency diff was captured for this trial."), "");
  lines.push("## Evidence", "");
  if (report.commit && /^[a-f\d]{40}$/i.test(report.commit)) lines.push(`- Commit · ${report.commit}`);
  else lines.push("- Commit unavailable for this trial.");
  if (report.attempt) lines.push(`- CI attempt · ${report.attempt}`);
  if (report.runUrl && /^https:\/\/github\.com\/[a-z\d-]+\/[a-z\d._-]+\/actions\/runs\/\d+(?:\/attempts\/\d+)?$/i.test(report.runUrl)) {
    lines.push(`- [GitHub Actions run and logs](${report.runUrl})`);
  }
  if (report.localEvidence) lines.push(`- Local evidence · ${text(report.localEvidence)}`);
  if (report.localDiff) lines.push(`- Local proposal diff · ${text(report.localDiff)}`);
  if (report.diffUrl && safeDiffUrl(report.diffUrl)) lines.push(`- [Download dependency diff](${report.diffUrl}) from this KAVACH dashboard.`);
  return lines.join("\n").trimEnd() + "\n";
}
