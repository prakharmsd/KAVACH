"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { apiOutcomeStep, browserCheckResult, browserOutcomeStep, browserSmokeStep, ciAttemptUrl, ciCheckLabel, ciDuration, dependencyTreeStep, requiredCiChecks, requiredScriptSteps, type CiProjectSettings, type CiRunRecord, type CiStatus } from "@/core/ci-upgrade";
import type { UpgradeChoice } from "@/core/upgrade-suggestions";
import { ciVerdict, preferredTrial, type UpgradeVerdict } from "@/core/upgrade-verdict";
import type { CiAdvisoryEvidence } from "@/core/ci-advisory-evidence";
import { formatUpgradeEvidence, formatUpgradeReport, type UpgradeReport } from "@/core/upgrade-report";
import { downloadMarkdown } from "./download-markdown";
import { RegressionEvidence } from "./regression-evidence";
import type { PackageSourceImpact } from "@/core/impact-analysis";
import { UnifiedUpgradeEvidence } from "./unified-upgrade-evidence";
import { pairedChecks, type CheckPair } from "@/core/unified-verdict";

async function ciRequest<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/project-trials", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Could not access the CI trial.");
  return result;
}

const labels: Record<string, string> = { success: "Passed", failure: "Failed", skipped: "Skipped", cancelled: "Cancelled", pending: "Pending", timed_out: "Timed out" };

function AttemptHistory({ scanId, run, latest }: { scanId: string; run: CiRunRecord; latest: number }) {
  const [result, setResult] = useState<CiStatus>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const attempt = Number(new FormData(event.currentTarget).get("attempt"));
    setBusy(true);
    setResult(undefined);
    setMessage("");
    try { setResult(await ciRequest<CiStatus>({ action: "ci-status", scanId, runId: run.id, attempt })); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not load the attempt."); }
    finally { setBusy(false); }
  }
  const logs = result?.runAttempt && ciAttemptUrl(run.repo, run.id, result.runAttempt);
  return <details className="trial-evidence"><summary>GitHub Actions attempt history</summary>
    <form onSubmit={lookup} className="trial-form">
      <label className="project-name-field">Earlier attempt <input type="number" name="attempt" min="1" max={latest - 1} defaultValue={latest - 1} required /></label>
      <button className="secondary-button" disabled={busy}>{busy ? "Loading…" : "View attempt"}</button>
    </form>
    {message && <p role="alert">{message}</p>}
    {result && <div className="local-results" aria-live="polite">
      <h3>Attempt {result.runAttempt} · {labels[result.conclusion ?? "pending"] ?? result.conclusion}</h3>
      <ul>{result.checks.map(check => <li key={check.phase + check.check}>
        {check.phase === "baseline" ? "Before upgrade" : "After upgrade"} · {ciCheckLabel(check.check, run.checkTitle)} · {labels[check.result] ?? check.result}
      </li>)}</ul>
      {logs && <a href={logs} target="_blank" rel="noreferrer">View logs for attempt {result.runAttempt} ↗</a>}
    </div>}
  </details>;
}

export function CiUpgradeForm({ scanId, saved, settings, suggestion, parentSelection, docker, dockerExport, dockerHistory }: {
  scanId: string;
  saved: CiRunRecord | null;
  settings?: CiProjectSettings | null;
  suggestion?: UpgradeChoice;
  parentSelection?: UpgradeChoice;
  docker?: { verdict: UpgradeVerdict; upgrade: string; requested: string; installed?: string; checks: CheckPair[]; recordedAt: number; evidence: ReactNode };
  dockerExport?: UpgradeReport;
  dockerHistory?: ReactNode;
}) {
  const defaults = saved ?? settings;
  const [run, setRun] = useState(saved);
  const [status, setStatus] = useState<CiStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [pollVersion, setPollVersion] = useState(0);
  const [now, setNow] = useState<number>();
  const [advisory, setAdvisory] = useState<{ key: string; result?: CiAdvisoryEvidence; error?: string }>();
  const [retryAdvisories, setRetryAdvisories] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [sourceImpact, setSourceImpact] = useState<{ status: string; entry?: { file: string; status: string }; packages: PackageSourceImpact[] }>();
  const [sourceError, setSourceError] = useState("");
  const [sourceBusy, setSourceBusy] = useState(false);
  const [checkTitle, setCheckTitle] = useState(defaults?.checkTitle ?? "");
  const [targetedCheck, setTargetedCheck] = useState(Boolean(defaults?.checkTitle));
  const [checkFields, setCheckFields] = useState({ page: defaults?.page ?? "/", ready: defaults?.ready ?? "main",
    click: defaults?.click ?? "", expected: defaults?.expected ?? "" });
  const [approved, setApproved] = useState(false);
  const trialDetails = useRef<HTMLDetailsElement>(null);
  const checkTitleInput = useRef<HTMLInputElement>(null);
  const [editRequest, setEditRequest] = useState(0);
  useEffect(() => {
    if (editRequest && trialDetails.current) {
      trialDetails.current.open = true;
      checkTitleInput.current?.focus();
    }
  }, [editRequest]);
  const inProgress = Boolean(run && status?.status !== "completed");
  const busyOrWaiting = busy || (inProgress && !pollError);
  useEffect(() => {
    if (!inProgress) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [inProgress]);
  useEffect(() => {
    if (!run) return;
    const runId = run.id;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const current = await ciRequest<CiStatus>({ action: "ci-status", scanId, runId }, controller.signal);
        if (controller.signal.aborted) return;
        setStatus(current);
        setPollError("");
        if (current.status === "completed") return;
      } catch (error) {
        if (controller.signal.aborted) return;
        setPollError(error instanceof Error ? error.message : "Could not refresh the workflow status.");
      }
      timer = window.setTimeout(poll, 8000);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [run, scanId, pollVersion]);

  const runId = run?.id;
  const attempt = status?.status === "completed" ? status.runAttempt : undefined;
  const artifactsReady = ["baseline", "upgrade"].every(phase => status?.checks.some(check =>
    check.phase === phase && check.check === "Upload installed lockfile" && check.result === "success"));
  const evidenceKey = `${runId}:${attempt}:${retryAdvisories}`;
  useEffect(() => {
    if (!runId || !attempt || !artifactsReady) return;
    const controller = new AbortController();
    void ciRequest<CiAdvisoryEvidence>({
      action: "ci-advisories", scanId, runId, attempt, refresh: retryAdvisories > 0,
    }, controller.signal).then(result => {
      if (!controller.signal.aborted) setAdvisory({ key: evidenceKey, result });
    }).catch(error => {
      if (!controller.signal.aborted) setAdvisory({ key: evidenceKey, error: error instanceof Error ? error.message : "Could not verify the advisories." });
    });
    return () => controller.abort();
  }, [scanId, runId, attempt, artifactsReady, evidenceKey, retryAdvisories]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError("");
    setBusy(true);
    try {
      const scripts = fields.getAll("requiredScript").join(",") || undefined;
      const apiPath = String(fields.get("apiPath") ?? "").trim() || undefined;
      const apiExpected = String(fields.get("apiExpected") ?? "") || undefined;
      const next = await ciRequest<CiRunRecord>({ ...Object.fromEntries(fields), scripts, apiPath, apiExpected,
        workspace: String(fields.get("workspace") ?? "").trim() || undefined,
        findingPath: parentSelection?.findingPath, action: "ci-start", scanId, approved: fields.has("approved") });
      setStatus(undefined);
      setPollError("");
      setRetryAdvisories(0);
      setRun(next);
      setApproved(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not start the CI trial.");
    } finally {
      setBusy(false);
    }
  }

  const current = preferredTrial(run?.recordedAt, docker?.recordedAt);
  const duration = status?.completedAt || now !== undefined
    ? ciDuration(status?.createdAt ?? (run ? new Date(run.recordedAt).toISOString() : undefined), status?.completedAt, now ?? 0)
    : null;
  const visibleAdvisory = advisory?.key === evidenceKey ? advisory : undefined;
  const comparison = visibleAdvisory?.result;
  const compared = comparison?.status === "complete" ? comparison : undefined;
  const securityNeedsReview = Boolean(compared?.remaining.length || compared?.introduced.length ||
    run?.findingPath && comparison?.transitiveFinding?.status !== "cleared");
  const required = requiredCiChecks(run?.scripts, run?.apiPath);
  let verdict = current === "ci" && run ? ciVerdict(status, run.page, Boolean(run.click), Boolean(pollError), run.checkTitle, required) : docker?.verdict;
  if (verdict?.tone === "ready" && (current === "docker" || !compared || comparison?.to !== run?.to || securityNeedsReview)) {
    verdict = { ...verdict, tone: "inconclusive", title: "Inconclusive",
      reason: securityNeedsReview && current === "ci"
        ? "The project checks passed. The advisory comparison found issues that need review."
        : "The project checks passed. Advisory clearance for the requested version is unverified." };
  }
  const plannedCiChecks = ["Verify scanned lockfile", "Install dependencies", "Build frontend", browserSmokeStep];
  if (status?.checks.some(check => check.check === browserOutcomeStep)) plannedCiChecks.push(browserOutcomeStep);
  if (status?.checks.some(check => check.check === dependencyTreeStep)) plannedCiChecks.push(dependencyTreeStep);
  if (status?.status === "completed") {
    plannedCiChecks.push(...new Set([...required, ...Object.values(requiredScriptSteps), apiOutcomeStep]));
  } else {
    plannedCiChecks.push(...required);
  }
  const missingCiResult = status?.status === "completed" ? "Not run" : pollError ? "Unverified" : "Pending";
  const ciResult = (name: string, phase: string) => {
    const result = status?.checks.find(check => check.check === name && check.phase === phase)?.result;
    if (result === "skipped") return "Not run";
    return result && result !== "pending" ? labels[result] ?? result : undefined;
  };
  const ciCheckPairs = pairedChecks(plannedCiChecks, plannedCiChecks.map(name => ({
    name, before: ciResult(name, "baseline"), after: ciResult(name, "upgrade"),
  })), missingCiResult).map(row => ({
    ...row,
    name: required.includes(row.name) ? row.name : ciCheckLabel(row.name, run?.checkTitle).replace(/^Required /, ""),
  }));
  const runUrl = run ? (status?.runAttempt ? ciAttemptUrl(run.repo, run.id, status.runAttempt) : undefined) ??
    `https://github.com/${run.repo}/actions/runs/${run.id}` : undefined;
  const diffPath = comparison?.hasDiff && attempt && runId
    ? `/api/project-trials/diff?${new URLSearchParams({ scan: scanId, run: String(runId), attempt: String(attempt) })}` : undefined;
  const checkingAdvisories = Boolean(attempt && artifactsReady && !visibleAdvisory);
  function editSuggestedCheck() {
    setApproved(false);
    setTargetedCheck(true);
    if (!targetedCheck) {
      setCheckTitle("Open a key project workflow");
      setCheckFields(fields => ({ page: fields.page, ready: "", click: "", expected: "" }));
    }
    setEditRequest(request => request + 1);
  }
  function editCheckField(field: keyof typeof checkFields, value: string) {
    setApproved(false);
    setCheckFields(fields => ({ ...fields, [field]: value }));
  }
  async function inspectSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const folder = String(fields.get("folder") ?? "").trim();
    const entry = String(fields.get("entry") ?? "").trim();
    setSourceBusy(true);
    setSourceImpact(undefined);
    setSourceError("");
    try {
      setSourceImpact(await ciRequest({ action: "inspect-impact", scanId, folder, entry: entry || undefined }));
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : "Could not inspect local source.");
    } finally { setSourceBusy(false); }
  }
  const exportable = current === "docker" ? dockerExport : run && verdict && status?.status === "completed" ? {
    project: run.repo + " · " + run.project + (run.workspace ? " · " + run.workspace : ""), dependency: run.name, from: comparison?.from,
    to: comparison?.to ?? run.to,
    targetVerified: comparison?.to === run.to,
    verdict, commit: status.commit, attempt: status.runAttempt, runUrl, duration,
    lockfiles: comparison?.lockfiles,
    checkConfiguration: { framework: run.framework ?? "vite", page: run.page, ready: run.ready, click: run.click, expected: run.expected,
      scripts: run.scripts, apiPath: run.apiPath, apiExpected: run.apiExpected },
    checks: status.checks.map(check => ({
      phase: check.phase === "baseline" ? "Before upgrade" : "After upgrade", name: ciCheckLabel(check.check, run.checkTitle),
      result: check.result === "pending" ? "No result recorded" : labels[check.result] ?? check.result,
    })),
    advisories: comparison,
    advisoryNote: "No verified advisory comparison was available when this report was exported.",
  } satisfies UpgradeReport : undefined;
  async function exportDecision(report: UpgradeReport, filename: string, savedDiff?: string) {
    setExporting(true);
    try {
      if (savedDiff) {
        try {
          const response = await fetch(savedDiff, { signal: AbortSignal.timeout(10000) });
          if (!response.ok) throw new Error("Dependency diff unavailable");
          report = { ...report, dependencyDiff: await response.text() };
        } catch {
          report = { ...report, diffNote: "The saved dependency diff could not be loaded when this report was exported." };
        }
      }
      if (filename.endsWith(".json")) downloadMarkdown(formatUpgradeEvidence(report), filename, "application/json;charset=utf-8");
      else downloadMarkdown(formatUpgradeReport(report), filename);
    } finally { setExporting(false); }
  }
  return <>
    <div className="upgrade-verdict" data-tone={verdict?.tone ?? "pending"} aria-live="polite">
      <h3>{verdict?.title ?? "Awaiting trial"}</h3>
      {verdict ? <>
        <p className="verdict-source">{current === "ci" && run ? `${run.name}${comparison?.from ? " " + comparison.from : ""} → ${run.to} · GitHub Actions` : `${docker?.upgrade} · Docker`}</p>
        <p>{verdict.reason}</p>
        {verdict.firstFailure && <p><strong>First failed step</strong> · {verdict.firstFailure.category} · {verdict.firstFailure.step}</p>}
        {verdict.coverage && <p>{verdict.coverage}</p>}
        {current === "ci" && run && <UnifiedUpgradeEvidence requested={run.to} installed={comparison?.to}
          comparison={comparison} checks={ciCheckPairs}
          outsideDependencyScope={comparison?.outsideDependencyScope} transitiveFinding={comparison?.transitiveFinding}
          advisoryNote={visibleAdvisory?.error ?? (comparison?.status === "incomplete" ? comparison.reason :
            artifactsReady ? "Checking both installed lockfiles…" : "Verified lockfiles from both phases are required.")}
          retry={artifactsReady && visibleAdvisory ? () => setRetryAdvisories(count => count + 1) : undefined} />}
        {current === "docker" && docker && <UnifiedUpgradeEvidence requested={docker.requested} installed={docker.installed}
          checks={docker.checks} advisoryNote="This Docker trial did not record a before-and-after advisory comparison." />}
      </> : <p>No upgrade was tested in this scan. Choose GitHub Actions or Docker to run a trial.</p>}
    </div>
    {current === "ci" && run && status && verdict?.tone === "regression" && <RegressionEvidence verdict={verdict} logUrl={runUrl}
      checks={status.checks.map(check => ({ phase: check.phase === "baseline" ? "Before" : "After",
        name: ciCheckLabel(check.check, run.checkTitle), result: labels[check.result] ?? check.result }))} />}
    {(!inProgress || pollError) && <section className="local-results verdict-follow-up" aria-labelledby="verdict-follow-up-title">
      <h3 id="verdict-follow-up-title">What would change this verdict?</h3>
      <p>{verdict?.tone === "regression" ? "A fresh passing before-and-after check would give you evidence to review a revised upgrade. Start with the workflow that failed."
        : verdict?.firstFailure ? "Resolve the recorded failure first. Then check a workflow users rely on to compare the two versions."
        : "Check a workflow you rely on, such as opening an existing project. A build or page-load check can miss a broken interaction."}</p>
      <button type="button" className="secondary-button" disabled={Boolean(busyOrWaiting)} onClick={editSuggestedCheck}>
        {targetedCheck ? "Review or edit project check" : "Edit suggested project check"}
      </button>
      <details>
        <summary>Find source references for this scan</summary>
        <form className="trial-form" onSubmit={inspectSource}>
          <label className="project-name-field">Local project folder<input name="folder" required placeholder="Folder containing the scanned lockfile" /></label>
          <label className="project-name-field">Source entry file (optional)<input name="entry" maxLength={400} placeholder="src/index.ts" /></label>
          <button className="secondary-button" disabled={sourceBusy}>{sourceBusy ? "Reading source…" : "Find references"}</button>
        </form>
        {sourceError && <p role="alert">{sourceError}</p>}
        {sourceImpact && <div aria-live="polite">
          {sourceImpact.status === "partial" && <p>Some files could not be inspected.</p>}
          {sourceImpact.entry?.status === "unavailable" && <p>The entry file was unavailable. Showing direct references only.</p>}
          {sourceImpact.packages.length ? <>
            <p>Choose a behavior that uses one of these files and verify it before and after the upgrade.</p>
            <ul>{sourceImpact.packages.map(item => <li key={item.packageName}>
              <strong>{item.packageName}</strong> · {item.referenceCount} static references
              {item.entryTrace && <p>Static entry path · <code>{[...item.entryTrace, item.packageName].join(" → ")}</code></p>}
              <ul>{item.sourceFiles.map(file => <li key={file}><code>{file}</code></li>)}</ul>
            </li>)}</ul>
          </> : <p>No matching static imports were found. Indirect or runtime usage may still exist.</p>}
        </div>}
      </details>
    </section>}
    {current === "ci" && run?.checkTitle && <section className="local-results" aria-labelledby="approved-check-title">
      <h3 id="approved-check-title">{run.checkTitle}</h3>
      <p>Approved browser check on <code>{run.page}</code>{run.click ? " with the configured click and expected result" : " with the configured visible element"}.</p>
      <dl>{([ ["Before upgrade", "baseline"], ["After upgrade", "upgrade"] ] as const).map(([label, phase]) => {
        const result = browserCheckResult(status, phase);
        return <div key={phase}><dt>{label}</dt><dd data-outcome={result.toLowerCase()}>{result}</dd></div>;
      })}</dl>
    </section>}
    {exportable && <button type="button" className="secondary-button" disabled={exporting || (current === "ci" && checkingAdvisories)}
      onClick={() => void exportDecision(exportable, `kavach-upgrade-${current === "ci" ? run?.id : scanId}.md`, current === "ci" ? diffPath : undefined)}>
      {exporting ? "Preparing report…" : current === "ci" && checkingAdvisories ? "Comparing advisories…" : "Download upgrade decision (Markdown)"}
    </button>}
    {exportable && <button type="button" className="secondary-button" disabled={exporting || (current === "ci" && checkingAdvisories)}
      onClick={() => void exportDecision(exportable, `kavach-upgrade-${current === "ci" ? run?.id : scanId}.json`, current === "ci" ? diffPath : undefined)}>
      Download upgrade evidence (JSON)
    </button>}
    {current === "ci" && diffPath && <p><a href={diffPath}>Download dependency diff</a></p>}
    {current === "ci" && status && <div className="ci-progress">
      <p>{status.status === "completed" ? "CI duration" : "CI elapsed time"}{duration ? ` · ${duration}` : ""}</p>
      {status.status !== "completed" && (status.jobs?.length ? <ul>{status.jobs.map(job =>
        <li key={job.phase}><strong>{job.phase === "baseline" ? "Before upgrade" : "After upgrade"}</strong> · {job.activeStep ??
          (job.status === "queued" ? "Waiting for a runner" : job.status === "completed" ? "Job finished" : job.status.replaceAll("_", " "))}</li>)}</ul>
        : <p>{status.status === "queued" ? "Waiting for a GitHub runner." : "Waiting for the first job update."}</p>)}
    </div>}
    {run && <details className="trial-evidence">
      <summary>{current === "ci" ? "View GitHub Actions check results" : "Earlier GitHub Actions trial"}</summary>
      <div className="local-results" aria-live="polite">
      <h3>GitHub Actions trial</h3>
      <p>{run.name} → {run.to} · {status?.conclusion ? labels[status.conclusion] ?? status.conclusion : status?.status.replaceAll("_", " ") ?? "Waiting for runner"}</p>
      {status?.checks.length ? <dl>{status.checks.map(check =>
        <div key={check.phase + check.check}><dt>{check.phase === "baseline" ? "Before upgrade" : "After upgrade"} · {ciCheckLabel(check.check, run.checkTitle)}</dt>
          <dd data-outcome={check.result === "success" ? "passed" : check.result === "failure" ? "failed" : undefined}>{labels[check.result] ?? check.result}</dd></div>)}</dl> : null}
      {pollError && <p role="alert">{pollError}</p>}
      <a className="history-label" href={runUrl} target="_blank" rel="noreferrer">View workflow and logs ↗</a>
      {status?.status === "completed" && <button type="button" className="secondary-button" onClick={() => setPollVersion(version => version + 1)}>Refresh GitHub result</button>}
      </div>
    </details>}
    {run && (status?.runAttempt ?? 0) > 1 && <AttemptHistory key={`${run.id}:${status?.runAttempt}`} scanId={scanId} run={run} latest={status!.runAttempt!} />}
    {docker && <details className="trial-evidence">
      <summary>{current === "docker" ? "View Docker check results" : "Earlier Docker trial"}</summary>
      {docker.evidence}
    </details>}
    {(Boolean(run?.previous.length) || dockerHistory) && <details className="trial-evidence">
      <summary>Previous trial attempts</summary>
      {run?.previous.map(attempt => <p key={attempt.id}>
        {attempt.name} → {attempt.to} · <a href={`https://github.com/${attempt.repo}/actions/runs/${attempt.id}`} target="_blank" rel="noreferrer">GitHub Actions run #{attempt.id}</a>
      </p>)}
      {dockerHistory}
    </details>}
    <details ref={trialDetails} open={Boolean(parentSelection) || (current !== "docker" && !run)}>
      <summary>Run on GitHub Actions without local Docker</summary>
      <p>Add <code>.github/workflows/kavach-frontend.yml</code> to the target repository’s default branch and sign in with <code>gh auth login</code>. The selected ref must contain the workflow and scanned lockfile.</p>
      {!saved && settings && <p>Project settings restored from a previous scan with the same lockfile. Review them before starting.</p>}
    <form className="trial-form" onSubmit={submit}>
      <fieldset disabled={Boolean(busyOrWaiting)}>
        <label className="project-name-field">GitHub repository<input name="repo" required placeholder="owner/repository" defaultValue={defaults?.repo} /></label>
        <label className="project-name-field">Branch or tag<input name="ref" required defaultValue={defaults?.ref ?? "main"} /></label>
        <label className="project-name-field">Framework<select name="framework" defaultValue={defaults?.framework ?? "vite"} onChange={() => setApproved(false)}>
          <option value="vite">Vite</option><option value="next">Next.js</option><option value="sveltekit">SvelteKit (Node adapter)</option>
          <option value="astro">Astro (standalone Node adapter)</option>
        </select></label>
        <label className="project-name-field trial-folder">Project path in repository<input name="project" required defaultValue={defaults?.project ?? "."} /><small>Use a dot for the repository root or a path such as platform/frontend.</small></label>
        <label className="project-name-field trial-folder">npm workspace path (optional)
          <input name="workspace" maxLength={200} defaultValue={defaults?.workspace} placeholder="packages/web" onChange={() => setApproved(false)} />
          <small>For a workspace, use the folder containing the shared package-lock.json as the project path. Enter the workspace path relative to that folder.</small>
        </label>
        <label className="project-name-field">Direct npm dependency<input name="name" required defaultValue={parentSelection?.name ?? saved?.name ?? suggestion?.name} /></label>
        <label className="project-name-field">Target version<input name="to" required defaultValue={parentSelection?.to ?? saved?.to ?? suggestion?.to} /></label>
        {targetedCheck && <label className="project-name-field trial-folder">Check name<input ref={checkTitleInput} name="checkTitle" required maxLength={80}
          value={checkTitle} onChange={event => { setCheckTitle(event.currentTarget.value); setApproved(false); }} />
          <small>Use a route and selectors from your project. Choose a workflow that works in the local preview without external services.</small></label>}
        <label className="project-name-field">Page to open<input name="page" required value={checkFields.page} onChange={event => editCheckField("page", event.currentTarget.value)} /></label>
        <label className="project-name-field">Visible element (CSS selector)<input name="ready" required value={checkFields.ready} onChange={event => editCheckField("ready", event.currentTarget.value)} /></label>
        <label className="project-name-field">Element to click (optional)<input name="click" required={Boolean(checkFields.expected.trim())}
          value={checkFields.click} onChange={event => editCheckField("click", event.currentTarget.value)} /></label>
        <label className="project-name-field">Element to show after click (CSS selector)<input name="expected" required={Boolean(checkFields.click.trim())}
          value={checkFields.expected} onChange={event => editCheckField("expected", event.currentTarget.value)} /></label>
        <fieldset className="trial-folder" onChange={() => setApproved(false)}>
          <legend>Additional required checks</legend>
          {Object.keys(requiredScriptSteps).map(script => <label key={script} className="trial-consent">
            <input type="checkbox" name="requiredScript" value={script} defaultChecked={defaults?.scripts?.split(",").includes(script)} /> npm run {script}
          </label>)}
          <label className="project-name-field">Local preview API path (optional)<input name="apiPath" maxLength={200} placeholder="/api/health" defaultValue={defaults?.apiPath} />
            <small>Requires HTTP 2xx from the loopback server on both versions. Use a local endpoint that needs no credentials.</small></label>
          <label className="project-name-field">Expected response text (optional)<input name="apiExpected" maxLength={160} defaultValue={defaults?.apiExpected} /></label>
        </fieldset>
        <label className="trial-consent"><input type="checkbox" name="approved" required checked={approved} onChange={event => setApproved(event.currentTarget.checked)} />
          {" I approve running the configured checks before and after the upgrade on GitHub Actions."}</label>
        <button type="submit" className="primary-button">{busy ? "Starting CI trial…" : targetedCheck ? "Run approved check before and after" : "Run build and browser checks in CI"}</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
    </details>
  </>;
}
