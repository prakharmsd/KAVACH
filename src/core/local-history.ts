import { requiredCiChecks } from "./ci-upgrade.ts";
import { randomUUID } from "node:crypto";
import { lstat, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ciAttemptUrl, ciCheckLabel, type CiRun, type CiStatus } from "./ci-upgrade.ts";
import { loadCiRun } from "./ci-upgrade-store.ts";
import { clearScanHistory, deleteStoredScan, listScanHistory, loadStoredScan, type StoredScanRecord } from "./scan-history.ts";
import { savedLocalVerification, type DashboardTrial } from "./dashboard-trial.ts";
import type { UpgradeTrialReport } from "./trial.ts";
import type { CiAdvisoryEvidence } from "./ci-advisory-evidence.ts";
import { ciVerdict, dockerVerdict, type UpgradeVerdict } from "./upgrade-verdict.ts";
import { compareUpgradeAdvisories, type AdvisoryComparison } from "./upgrade-advisories.ts";
import { historyCutoff } from "./history-cutoff.ts";
import { gitLabJobUrl, type GitLabProvenance } from "./gitlab-import.ts";

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const positive = /^[1-9]\d{0,14}$/;
const demoFiles = { upgrade: "trial-report.json", regression: "regression-demo.json" } as const;
const defaultReports = () => path.resolve("reports");

type HistoryKind = "Scan" | "Local trial" | "GitHub Actions" | "GitLab" | "Upgrade demo" | "Regression demo" | "Saved CLI summary" | "User-reported checks";
export interface HistoryEntry {
  key: string;
  project: string;
  kind: HistoryKind;
  title: string;
  status: string;
  recordedAt: string;
  examples?: true;
}

interface ReportCheck { name: string; result: string; diagnostic?: string }
export interface HistoryReport extends HistoryEntry {
  summary?: string;
  firstFailure?: UpgradeVerdict["firstFailure"];
  scan?: StoredScanRecord;
  checks: ReportCheck[];
  pairedChecks?: { attempt: number; rows: { name: string; baseline: string; candidate: string }[] }[];
  advisories?: (AdvisoryComparison & { attempt?: number })[];
  links?: { label: string; url: string }[];
  raw: unknown;
}

async function dirFiles(directory: string) {
  return readdir(/*turbopackIgnore: true*/ directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [] as string[];
    throw error;
  });
}

async function savedFile<T>(file: string) {
  try {
    const [raw, metadata] = await Promise.all([readFile(/*turbopackIgnore: true*/ file, "utf8"), stat(/*turbopackIgnore: true*/ file)]);
    return { value: JSON.parse(raw) as T, savedAt: metadata.mtime.toISOString() };
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

const exitLabel = (exit: number | null) => exit === 0 ? "Passed" : exit === null ? "No exit status" : "Failed";
const upgradeTitle = (item: { name: string; from?: string; to: string }) => `${item.name}${item.from ? ` ${item.from}` : ""} → ${item.to}`;
const sourceLabels: Record<string, string> = { success: "Passed", failure: "Failed", skipped: "Skipped", cancelled: "Cancelled", pending: "Pending" };

async function localTrial(id: string, dir: string, label?: string, cutoff = 0): Promise<HistoryReport | null> {
  const record = await savedFile<DashboardTrial>(path.join(dir, "project-trials", id, "report.json"));
  const trial = record?.value;
  if (!trial || Date.parse(record.savedAt) <= cutoff || typeof trial.project !== "string" || typeof trial.name !== "string" || !Array.isArray(trial.checks)) return null;
  const verdict = dockerVerdict(trial);
  const imported = (await savedFile<GitLabProvenance>(path.join(dir, "project-trials", id, "gitlab.json")))?.value;
  const job = gitLabJobUrl(imported?.job);
  const provenance = job && imported && /^[a-f0-9]{64}$/.test(imported.reportSha256) ? {
    summary: [trial.error || verdict.reason, "Job URL supplied at import. GitLab did not authenticate these uploaded artifacts.",
      "Original report SHA-256 " + imported.reportSha256,
      ...(imported.diffSha256 ? ["Proposal diff SHA-256 " + imported.diffSha256] : [])].join("\n"),
    links: [{ label: "GitLab job", url: job }], raw: { report: trial, provenance: imported },
  } : undefined;
  return { key: `trial.${id}`, project: label ?? trial.project, kind: provenance ? "GitLab" : "Local trial", title: upgradeTitle(trial),
    status: trial.status === "preview" ? "Proposal only" : trial.status === "dependency-checks-passed" ? "Dependency checks passed" : verdict.title,
    recordedAt: record.savedAt, summary: trial.error || verdict.reason, firstFailure: verdict.firstFailure, raw: trial,
    checks: trial.checks.map(check => ({ name: check.name, result: exitLabel(check.exit), diagnostic: check.diagnostic })), ...provenance };
}

async function cliSummary(dir: string): Promise<HistoryReport | null> {
  const stored = await savedFile<DashboardTrial>(path.join(dir, "latest-project-test.json"));
  const trial = stored?.value;
  if (!trial || typeof trial.name !== "string" || !trial.testChecks) return null;
  return { key: "cli.latest", project: trial.project, kind: "Saved CLI summary", title: upgradeTitle(trial), recordedAt: stored.savedAt,
    status: trial.status === "project-tests-passed" ? "Tests passed" : "Inconclusive",
    summary: `${trial.testChecks.passed} of ${trial.testChecks.planned} planned project test runs passed.`, checks: [], raw: trial };
}

function savedSummaryMatches(summary: HistoryReport, report: HistoryReport) {
  const snapshot = summary.raw as DashboardTrial & { trialId?: string };
  if (snapshot.trialId) return report.key === `trial.${snapshot.trialId}`;
  return snapshot.project === (report.raw as DashboardTrial).project && summary.title === report.title &&
    Math.abs(Date.parse(summary.recordedAt) - Date.parse(report.recordedAt)) < 3000;
}

export async function loadSavedCiEvidence(scanId: string, runId: number, dir = defaultReports(), savedFiles?: string[]) {
  if (!uuid.test(scanId) || !Number.isSafeInteger(runId) || runId < 1) return { attempts: [], advisories: [] };
  const scansDir = path.join(dir, "scans");
  const prefix = `${scanId}.${runId}.`;
  const files = (savedFiles ?? await dirFiles(scansDir)).filter(file => file.startsWith(prefix));
  const attempts = (await Promise.all(files.filter(file => /^\d+\.ci-status\.json$/.test(file.slice(prefix.length)))
    .map(async file => (await savedFile<CiStatus>(path.join(scansDir, file)))?.value)))
    .filter((status): status is CiStatus => Boolean(status?.runAttempt && Array.isArray(status.checks)))
    .sort((left, right) => (right.runAttempt ?? 0) - (left.runAttempt ?? 0));
  const advisories = (await Promise.all(files.filter(file => /^\d+\.advisories\.json$/.test(file.slice(prefix.length)))
    .map(async file => (await savedFile<CiAdvisoryEvidence>(path.join(scansDir, file)))?.value)))
    .filter((evidence): evidence is CiAdvisoryEvidence => evidence?.runId === runId);
  return { attempts, advisories };
}

async function ciHistory(scan: Pick<StoredScanRecord, "id">, project: string, run: CiRun & { recordedAt: number }, dir: string, savedFiles?: string[]): Promise<HistoryReport> {
  const { attempts, advisories } = await loadSavedCiEvidence(scan.id, run.id, dir, savedFiles);
  const latest = attempts[0];
  const assessment = latest && ciVerdict(latest, run.page, Boolean(run.click), false, run.checkTitle, requiredCiChecks(run.scripts, run.apiPath));
  const advisory = advisories.find(item => item.attempt === latest?.runAttempt && item.status === "complete");
  const needsReview = assessment?.tone === "ready" && advisory?.status === "complete" &&
    (advisory.introduced.length > 0 || advisory.remaining.some(item => item.name === run.name));
  const notes = needsReview ? "Compatibility checks passed. The advisory comparison found security issues that need review."
    : assessment?.reason ?? "A workflow was saved locally. Open the project trial to retrieve its checks from GitHub Actions.";
  const latestTime = latest?.completedAt ?? latest?.createdAt ?? new Date(run.recordedAt).toISOString();
  return { key: `ci.${scan.id}.${run.id}`, project, kind: "GitHub Actions", title: upgradeTitle({ ...run, from: advisory?.from }),
    status: needsReview ? "Inconclusive" : assessment?.title ?? "Checks unavailable locally", recordedAt: latestTime, summary: notes, firstFailure: assessment?.firstFailure,
    links: [{ label: "Project trial controls", url: `/?scan=${scan.id}#project-upgrade` }, ...attempts.flatMap(item => {
      const url = ciAttemptUrl(run.repo, run.id, item.runAttempt!);
      return url ? [{ label: `GitHub Actions attempt ${item.runAttempt}`, url }] : [];
    })],
    checks: attempts.flatMap(item => item.checks.map(check => ({ name: `Attempt ${item.runAttempt} · ${check.phase} · ${ciCheckLabel(check.check, run.checkTitle)}`, result: sourceLabels[check.result] ?? check.result }))),
    pairedChecks: attempts.flatMap(item => {
      if (!item.runAttempt || !item.checks.length) return [];
      const names = [...new Set(item.checks.map(check => check.check))];
      const result = (check: string, phase: "baseline" | "upgrade") => {
        const outcome = item.checks.find(entry => entry.check === check && entry.phase === phase)?.result;
        return outcome ? sourceLabels[outcome] ?? outcome : "No result";
      };
      return [{ attempt: item.runAttempt, rows: names.map(check => ({
        name: ciCheckLabel(check, run.checkTitle), baseline: result(check, "baseline"), candidate: result(check, "upgrade"),
      })) }];
    }),
    advisories, raw: { run, attempts, advisories } };
}

type RegressionTrial = { name: string; from: string; to: string; recordedAt?: string; verdict: { title: string; reason?: string }; checks: DashboardTrial["checks"] };

async function demoHistory(kind: keyof typeof demoFiles, dir: string): Promise<HistoryReport | null> {
  const record = await savedFile<UpgradeTrialReport | RegressionTrial>(path.join(/*turbopackIgnore: true*/ dir, demoFiles[kind]));
  if (!record?.value || !Object.keys(record.value).length) return null;
  const trial = record.value;
  const common = { project: "Bundled demos", examples: true as const, raw: trial };
  if (kind === "upgrade" && "package" in trial && Array.isArray(trial.commands)) {
    return { ...common, key: "demo.upgrade", kind: "Upgrade demo", title: upgradeTitle(trial.package), recordedAt: trial.generatedAt ?? record.savedAt,
      status: trial.status, summary: [trial.message, trial.baselineAudit && `Advisories before ${trial.baselineAudit.status} · After ${trial.afterAudit?.status ?? "unavailable"}`].filter(Boolean).join("\n"),
      advisories: trial.baselineAudit && trial.afterAudit ? [compareUpgradeAdvisories(trial.baselineAudit, trial.afterAudit)] : undefined,
      checks: trial.commands.map(check => ({ name: check.command, result: exitLabel(check.exitCode), diagnostic: [check.stdout, check.stderr].filter(Boolean).join("\n") })) };
  }
  if (kind === "regression" && "verdict" in trial && trial.verdict && Array.isArray(trial.checks)) {
    return { ...common, key: "demo.regression", kind: "Regression demo", title: upgradeTitle(trial), recordedAt: trial.recordedAt ?? record.savedAt,
      status: trial.verdict.title, summary: trial.verdict.reason, checks: trial.checks.map(check => ({ name: check.name, result: exitLabel(check.exit), diagnostic: check.diagnostic })) };
  }
  return null;
}

function scanHistory(scan: StoredScanRecord): HistoryReport {
  const report = scan.report;
  return { key: `scan.${scan.id}`, project: report.target.name, kind: "Scan", title: scan.fileName,
    recordedAt: report.generatedAt, status: report.status, scan, checks: [],
    summary: `${report.packagesScanned} package versions checked · ${report.vulnerablePackages} with findings`, raw: scan };
}

async function manualHistory(scan: StoredScanRecord, dir: string): Promise<HistoryReport | null> {
  const raw = await savedLocalVerification(scan.id, dir);
  if (!raw) return null;
  return { key: `manual.${scan.id}`, project: scan.report.target.name, kind: "User-reported checks", title: upgradeTitle(raw),
    recordedAt: raw.savedAt, status: "User-reported", summary: "These checks were recorded by the maintainer.", raw,
    checks: [{ name: `Before upgrade · ${raw.script}`, result: raw.before }, { name: `After upgrade · ${raw.script}`, result: raw.after }] };
}

async function linkedTrialProjects(scans: { id: string; targetName: string }[], dir: string) {
  const labels = new Map<string, string>();
  await Promise.all(scans.map(async scan => {
    const raw = await readFile(path.join(dir, "scans", `${scan.id}.trial`), "utf8").catch(() => "");
    let ids: unknown = [raw];
    if (raw.startsWith("[")) {
      try { ids = JSON.parse(raw); } catch { return; }
    }
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string" && uuid.test(id)) labels.set(id, scan.targetName);
  }));
  return labels;
}

export async function loadHistoryReport(key: string, dir = defaultReports()): Promise<HistoryReport | null> {
  const [kind, one, two, ...rest] = key.split(".");
  if (rest.length) return null;
  if (key === "demo.upgrade" || key === "demo.regression") return demoHistory(one as keyof typeof demoFiles, dir);
  if (key === "cli.latest") return cliSummary(dir);
  if (!one || !uuid.test(one)) return null;
  if (kind === "trial" && !two) {
    const [scans, cutoff] = await Promise.all([listScanHistory(dir, Infinity), historyCutoff(dir)]);
    const labels = await linkedTrialProjects(scans, dir);
    return localTrial(one, dir, labels.get(one), cutoff);
  }
  const scan = await loadStoredScan(one, dir);
  if (!scan) return null;
  if (kind === "scan" && !two) return scanHistory(scan);
  if (kind === "manual" && !two) return manualHistory(scan, dir);
  if (kind !== "ci" || !two || !positive.test(two)) return null;
  const ci = await loadCiRun(one, dir);
  const run = ci && [ci, ...ci.previous].find(entry => entry.id === Number(two));
  return run ? ciHistory(scan, scan.report.target.name, run, dir) : null;
}

export function historyGroupKey(entry: HistoryEntry) { return entry.examples ? "demos" : `project:${entry.project.trim().toLocaleLowerCase()}`; }

export async function listLocalHistory(dir = defaultReports()) {
  const [scanEntries, cutoff, scanFiles] = await Promise.all([listScanHistory(dir, Infinity), historyCutoff(dir), dirFiles(path.join(dir, "scans"))]);
  const labels = await linkedTrialProjects(scanEntries, dir);
  const [projects, local, upgrade, regression, cli] = await Promise.all([
    Promise.all(scanEntries.map(async entry => {
      const record = await loadStoredScan(entry.id, dir);
      if (!record) return [];
      const [ci, manual] = await Promise.all([loadCiRun(entry.id, dir), manualHistory(record, dir)]);
      const runs = ci ? await Promise.all([ci, ...ci.previous].map(run => ciHistory(record, entry.targetName, run, dir, scanFiles))) : [];
      return [scanHistory(record), ...runs, manual];
    })),
    dirFiles(path.join(dir, "project-trials")).then(ids => Promise.all(ids.filter(id => uuid.test(id)).map(id => localTrial(id, dir, labels.get(id), cutoff)))),
    demoHistory("upgrade", dir), demoHistory("regression", dir), cliSummary(dir),
  ]);
  const legacyCli = cli && !local.some(item => item && savedSummaryMatches(cli, item)) ? cli : null;
  const all = [...projects.flat(), ...local, upgrade, regression, legacyCli].filter((entry): entry is HistoryReport => entry !== null)
    .sort((one, two) => two.recordedAt.localeCompare(one.recordedAt));
  const groups = new Map<string, { key: string; label: string; examples?: true; entries: HistoryEntry[] }>();
  for (const report of all) {
    const { key, project, kind, title, status, recordedAt, examples } = report;
    const entry = { key, project, kind, title, status, recordedAt, examples };
    const groupKey = historyGroupKey(entry);
    const group = groups.get(groupKey) ?? { key: groupKey, label: project, examples, entries: [] };
    group.entries.push(entry);
    groups.set(groupKey, group);
  }
  return [...groups.values()].sort((one, two) => Number(Boolean(one.examples)) - Number(Boolean(two.examples)));
}

async function removeFile(file: string) {
  await rm(/*turbopackIgnore: true*/ file, { force: true });
}

async function removeTrial(id: string, dir: string) {
  if (!uuid.test(id)) throw new Error("Invalid trial ID");
  const parent = path.join(await realpath(/*turbopackIgnore: true*/ dir), "project-trials");
  const folder = path.join(parent, id);
  try {
    if (!((await lstat(/*turbopackIgnore: true*/ folder)).isDirectory()) ||
      path.relative(parent, await realpath(/*turbopackIgnore: true*/ folder)) !== id) throw new Error("Unexpected trial storage path");
    await rm(/*turbopackIgnore: true*/ folder, { recursive: true, force: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function removeCiRun(scanId: string, id: number, dir: string) {
  const saved = await loadCiRun(scanId, dir);
  if (!saved) return;
  const { previous, ...current } = saved;
  const [next, ...rest] = [current, ...previous].filter(run => run.id !== id);
  const directory = path.join(dir, "scans");
  const record = path.join(directory, `${scanId}.ci.json`);
  if (next) {
    const temporary = record + "." + randomUUID();
    try {
      await writeFile(/*turbopackIgnore: true*/ temporary, JSON.stringify({ ...next, previous: rest }), { flag: "wx" });
      await rename(/*turbopackIgnore: true*/ temporary, /*turbopackIgnore: true*/ record);
    } finally { await removeFile(temporary); }
  } else await removeFile(record);
  const prefix = `${scanId}.${id}.`;
  const files = (await dirFiles(directory)).filter(file => file.startsWith(prefix) && /^\d+\.(?:ci-status\.json|advisories\.json|dependency-diff\.txt)$/.test(file.slice(prefix.length)));
  await Promise.all(files.map(file => removeFile(path.join(directory, file))));
}

export async function deleteHistoryReport(key: string, dir = defaultReports()) {
  const report = await loadHistoryReport(key, dir);
  if (!report) return false;
  const [kind, id, run] = key.split(".");
  if (kind === "scan") return deleteStoredScan(id, dir);
  if (kind === "trial") {
    const summary = await cliSummary(dir);
    await removeTrial(id, dir);
    if (summary && savedSummaryMatches(summary, report)) {
      await removeFile(path.join(dir, "latest-project-test.json"));
    }
  } else if (kind === "ci") await removeCiRun(id, Number(run), dir);
  else if (kind === "manual") await removeFile(path.join(dir, "scans", id + ".local.json"));
  else await removeFile(path.join(/*turbopackIgnore: true*/ dir, kind === "demo" ? demoFiles[id as keyof typeof demoFiles] : "latest-project-test.json"));
  return true;
}

export async function clearHistoryGroup(key: string, dir = defaultReports()) {
  const group = (await listLocalHistory(dir)).find(item => item.key === key);
  if (!group) return false;
  // Delete runs before their scan so each trial can still resolve its saved project label.
  for (const entry of group.entries.filter(entry => entry.kind !== "Scan")) await deleteHistoryReport(entry.key, dir);
  for (const entry of group.entries.filter(entry => entry.kind === "Scan")) await deleteHistoryReport(entry.key, dir);
  return true;
}

export async function clearLocalHistory(dir = defaultReports()) {
  const now = Date.now();
  const trials = await dirFiles(path.join(dir, "project-trials"));
  await Promise.all(trials.filter(id => uuid.test(id)).map(async id => {
    if (await localTrial(id, dir)) await removeTrial(id, dir);
  }));
  await clearScanHistory(dir);
  const cutoff = path.join(dir, "local-history-cutoff.json");
  await writeFile(/*turbopackIgnore: true*/ cutoff, JSON.stringify(now));
}
