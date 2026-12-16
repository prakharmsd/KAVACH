import { requiredCiChecks } from "./ci-upgrade.ts";
import { ciCheckLabel, type CiRun, type CiStatus } from "./ci-upgrade.ts";
import type { CiAdvisoryEvidence } from "./ci-advisory-evidence.ts";
import type { DashboardTrial } from "./dashboard-trial.ts";
import type { AdvisoryComparison } from "./upgrade-advisories.ts";
import { ciVerdict, dockerVerdict, type UpgradeVerdict } from "./upgrade-verdict.ts";
import semver from "semver";

export interface CandidateCheck { name: string; phase: "Before" | "After" | "Setup"; result: string }

export function smallestVerifiedUpgrade(candidates: readonly UpgradeCandidate[]) {
  const [first] = candidates;
  if (candidates.length < 2 || !first?.contextKey || candidates.some(item => item.contextKey !== first.contextKey)) return;
  return candidates.filter(item => item.verdict.tone === "ready" && item.resolved === item.target &&
    semver.valid(item.target) && item.dependencyChanges && item.advisory?.status === "complete" &&
    (item.transitiveFixVerified || item.advisory.cleared.some(finding => finding.name === item.name)) && !item.advisory.introduced.length &&
    !item.advisory.remaining.some(finding => finding.name === item.name))
    .sort((a, b) => a.dependencyChanges!.length - b.dependencyChanges!.length || semver.compare(a.target, b.target))[0];
}

export function firstRecordedRegression<T extends CandidateCheck>(verdict: UpgradeVerdict, checks: readonly T[]) {
  if (verdict.tone !== "regression") return;
  const step = verdict.firstFailure?.step.replace(/^upgrade /, "");
  for (const after of checks) {
    if (after.phase !== "After" || after.result !== "Failed" || (step && step !== after.name)) continue;
    const before = checks.find(check => check.phase === "Before" && check.name === after.name && check.result === "Passed");
    if (before) return { before, after };
  }
}
export interface UpgradeCandidate {
  key: string;
  name: string;
  target: string;
  baseline?: string;
  resolved?: string;
  recordedAt: number;
  source: "GitHub Actions" | "Local Docker";
  context: string;
  contextKey?: string;
  transitiveFixVerified?: boolean;
  verdict: UpgradeVerdict;
  checks: CandidateCheck[];
  advisory?: AdvisoryComparison;
  dependencyChanges?: string[];
  reportHref: string;
}

const labels: Record<string, string> = {
  success: "Passed", failure: "Failed", skipped: "Skipped", cancelled: "Cancelled", pending: "No result recorded",
};

function candidateVerdict(compatibility: UpgradeVerdict, name: string, advisory?: AdvisoryComparison): UpgradeVerdict {
  if (compatibility.tone !== "ready") return compatibility;
  if (advisory?.status !== "complete") return { ...compatibility, tone: "inconclusive", title: "Inconclusive",
    reason: "The configured checks passed. Advisory clearance is unverified for this candidate." };
  if (advisory.remaining.some(item => item.name === name) || advisory.introduced.length) {
    return { ...compatibility, tone: "inconclusive", title: "Inconclusive",
      reason: "The configured checks passed. A target advisory remains or the upgrade introduced an advisory." };
  }
  return compatibility;
}

export function ciCandidate(run: CiRun & { recordedAt: number }, status: CiStatus, evidence: CiAdvisoryEvidence | undefined, scanId: string): UpgradeCandidate | null {
  if (status.status !== "completed" || !status.runAttempt) return null;
  const advisory = evidence && evidence.runId === run.id && evidence.attempt === status.runAttempt && !!status.commit &&
    evidence.commit === status.commit && evidence.to === run.to ? evidence : undefined;
  const commitLabel = status.commit?.slice(0, 12) ?? "Commit unavailable";
  const time = Date.parse(status.completedAt ?? status.createdAt ?? "");
  const verdict = candidateVerdict(ciVerdict(status, run.page, Boolean(run.click), false, run.checkTitle, requiredCiChecks(run.scripts, run.apiPath)), run.name, advisory);
  return {
    key: `ci.${run.id}.${status.runAttempt}`, name: run.name, target: run.to, baseline: advisory?.from, resolved: advisory?.to,
    recordedAt: Number.isFinite(time) ? time : run.recordedAt, source: "GitHub Actions",
    context: `${run.repo} · ${run.workspace ? `${run.project}/${run.workspace}` : run.project} · ${commitLabel} · attempt ${status.runAttempt}`,
    contextKey: status.commit && JSON.stringify(["ci", run.repo, run.project, status.commit, run.page, run.ready, run.click, run.expected,
      run.scripts, run.apiPath, run.apiExpected, run.findingPath, run.framework ?? "vite", run.workspace]),
    transitiveFixVerified: advisory?.transitiveFinding?.status === "cleared",
    verdict: verdict.tone === "ready" && run.findingPath && advisory?.transitiveFinding?.status !== "cleared"
      ? { ...verdict, tone: "inconclusive", title: "Inconclusive", reason: "Clearance of the selected transitive finding is unverified or the finding remains." }
      : verdict,
    advisory,
    checks: status.checks.map(check => ({ name: ciCheckLabel(check.check, run.checkTitle), phase: check.phase === "baseline" ? "Before" : "After", result: labels[check.result] ?? check.result })),
    reportHref: `/history/ci.${scanId}.${run.id}`,
  };
}

interface DockerCandidateEvidence {
  resolved?: string;
  comparison: AdvisoryComparison;
  checks: CandidateCheck[];
  contextKey?: string;
}

export function dockerCandidate(id: string, recordedAt: number, trial: DashboardTrial, evidence?: DockerCandidateEvidence): UpgradeCandidate | null {
  if (trial.status === "preview" || !trial.name || !trial.to || !Array.isArray(trial.checks) || !trial.checks.length) return null;
  const advisory = evidence?.resolved === trial.to ? evidence.comparison : undefined;
  const verdict = candidateVerdict(dockerVerdict(trial), trial.name, advisory);
  if (evidence) {
    verdict.coverage = (verdict.coverage ?? "") + " Administrator sign-in and the seeded project list were checked in a browser.";
    if (verdict.tone === "ready" && evidence.checks.some(check => check.result !== "Passed")) {
      verdict.tone = "inconclusive";
      verdict.title = "Inconclusive";
      verdict.reason = "A recorded browser check did not pass.";
    }
  }
  return {
    key: `trial.${id}`, name: trial.name, target: trial.to, baseline: trial.from || undefined,
    resolved: evidence ? evidence.resolved : trial.changes?.includes("package-lock.json") ? trial.to : undefined,
    recordedAt, source: "Local Docker", context: `${trial.project} · ${trial.checkScript ? `npm ${trial.checkScript === "test" ? "test" : `run ${trial.checkScript}`}` : "Dependency trial"} · ${evidence?.contextKey ? "source snapshot recorded" : "source revision unavailable"}`,
    contextKey: evidence?.contextKey,
    advisory,
    verdict,
    checks: [...trial.checks.map<CandidateCheck>(check => ({ name: check.name.replace(/^(baseline|upgrade) /, ""),
      phase: check.name.startsWith("baseline ") ? "Before" : check.name.startsWith("upgrade ") ? "After" : "Setup",
      result: check.exit === 0 ? "Passed" : check.exit === null ? "No exit status" : "Failed" })), ...(evidence?.checks ?? [])],
    reportHref: `/history/trial.${id}`,
  };
}

export function compareCandidateGroups(results: UpgradeCandidate[]) {
  const groups = new Map<string, Map<string, UpgradeCandidate>>();
  for (const candidate of [...results].sort((a, b) => b.recordedAt - a.recordedAt)) {
    const versions = groups.get(candidate.name) ?? new Map<string, UpgradeCandidate>();
    if (!versions.has(candidate.target)) versions.set(candidate.target, candidate);
    groups.set(candidate.name, versions);
  }
  return [...groups].filter(([, versions]) => versions.size > 1)
    .map(([name, versions]) => ({ name, candidates: [...versions.values()] }));
}

export type CandidateGroup = ReturnType<typeof compareCandidateGroups>[number];
