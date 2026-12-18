import path from "node:path";
import { createHash } from "node:crypto";
import { compatibilityCopy } from "@/core/compatibility-copy";
import { savedDashboardTrial, savedLocalVerification } from "@/core/dashboard-trial";
import { ProjectTrialForm } from "./project-trial-form";
import { CiUpgradeForm } from "./ci-upgrade-form";
import { loadCiProjectSettings, loadCiRun } from "@/core/ci-upgrade-store";
import { upgradeSuggestions, type UpgradeChoice } from "@/core/upgrade-suggestions";
import type { PackageScan } from "@/core/types";
import { dockerVerdict } from "@/core/upgrade-verdict";
import type { UpgradeReport } from "@/core/upgrade-report";
import { readProjectFile } from "@/core/project-check";
import { parseNpmLock, workspaceDependencyLocation } from "@/core/npm-lock";
import { dependencyDiff } from "@/core/dependency-diff";
import { RegressionEvidence } from "./regression-evidence";
import { HistoricalEstimate } from "./historical-estimate";
import { pairedChecks } from "@/core/unified-verdict";
import { UnifiedUpgradeEvidence } from "./unified-upgrade-evidence";
import { localTrialEvidence } from "@/core/local-trial-evidence";

async function savedParentComparison(trialFolder: string) {
  const folder = path.join(trialFolder, "parent-upgrade");
  try {
    const [evidence, metadata, before, after] = await Promise.all([
      localTrialEvidence(folder),
      readProjectFile(path.join(folder, "target.json"), 4096).then(text => JSON.parse(text) as
        { name: string; path: string; target: string; affected: string; advisory: string }),
      ...(["before", "after"] as const).map(side =>
        readProjectFile(path.join(folder, `${side}.package-lock.json`), 8 * 1024 * 1024)
          .then(text => parseNpmLock(JSON.parse(text.replace(/^\uFEFF/, ""))))),
    ]);
    const original = before?.find(pkg => pkg.path === metadata.path && pkg.name === metadata.name);
    const installed = after?.find(pkg => pkg.path === metadata.path && pkg.name === metadata.name);
    if (!evidence || !original || !installed || installed.version !== metadata.target) return;
    const cleared = evidence.comparison.status === "complete" &&
      evidence.comparison.cleared.some(item => item.name === metadata.affected && item.id === metadata.advisory);
    return { ...evidence, metadata, from: original.version, installed: installed.version, cleared };
  } catch {
    return undefined;
  }
}

interface ScanContext {
  digest?: string;
  findings?: PackageScan[];
  direct?: string[];
  id?: string;
  verifiedInput?: boolean;
  fileName: string;
  project: string;
  ecosystem?: string;
}

export async function CompatibilityPanel({ scan, parentSelection }: { scan: ScanContext; parentSelection?: UpgradeChoice }) {
  const saved = scan.id && scan.verifiedInput ? await savedDashboardTrial(scan.id) : null;
  const local = scan.id && scan.fileName === "package-lock.json" ? await savedLocalVerification(scan.id) : null;
  const choices = upgradeSuggestions(scan.findings ?? [], scan.direct);
  const ciRun = scan.id && scan.verifiedInput ? await loadCiRun(scan.id) : null;
  const settings = !ciRun && scan.id && scan.digest ? await loadCiProjectSettings(scan.digest, scan.id) : null;
  const result = saved && compatibilityCopy(saved.report);
  let dockerExport: UpgradeReport | undefined;
  let dockerInstalled: string | undefined;
  if (saved) {
    const { report, id } = saved;
    const evidenceFolder = `reports/project-trials/${id}`;
    const lockEvidence = report.changes.includes("package-lock.json") ? await Promise.all(["before", "after"].map(async side => {
      const contents = await readProjectFile(path.resolve(evidenceFolder, side, "package-lock.json"), 8 * 1024 * 1024);
      return { packages: parseNpmLock(JSON.parse(contents.replace(/^\uFEFF/, ""))), digest: createHash("sha256").update(contents).digest("hex") };
    })).then(([before, after]) => {
      const packages = Object.fromEntries(after.packages.map(pkg => [pkg.path, pkg]));
      const location = workspaceDependencyLocation(packages, report.name, report.workspace);
      dockerInstalled = location && packages[location]?.name === report.name ? packages[location].version : undefined;
      return { diff: dependencyDiff(before.packages, after.packages), digests: { before: before.digest, after: after.digest } };
    }).catch(() => undefined) : undefined;
    const verdict = dockerVerdict(report);
    dockerExport = {
      project: report.workspace ? `${scan.project} · ${report.workspace}` : scan.project, dependency: report.name, from: report.from, to: report.to,
      targetVerified: dockerInstalled === report.to,
      verdict: verdict.tone === "inconclusive" ? { ...verdict, reason: "The Docker trial did not establish a successful comparison. See the local report for diagnostics." } : verdict,
      checks: report.checks.map(check => ({
        phase: check.name.startsWith("baseline ") ? "Before upgrade" : check.name.startsWith("upgrade ") ? "After upgrade" : "Trial",
        name: check.name.replace(/^(baseline|upgrade) /, ""),
        result: check.exit === 0 ? "Passed" : check.exit === null ? "No exit status" : "Failed",
      })),
      dependencyDiff: lockEvidence?.diff,
      lockfiles: lockEvidence?.digests,
      checkConfiguration: report.checkScript ? { scripts: report.checkScript } : undefined,
      advisoryNote: "This Docker trial did not record a before-and-after advisory comparison.",
    };
  }
  const script = saved?.report.checkScript ?? (saved?.report.testChecks?.planned ? "test" : undefined);
  const historicalEstimate = !saved?.report.checkScript || script === "test";
  const command = script === "test" ? "npm test" : script ? `npm run ${script}` : undefined;
  const dockerCheck = (name: string) => {
    const step = saved?.report.checks.find(check => check.name === name);
    return step ? step.exit === 0 ? "Passed" : step.exit === null ? "Unverified" : "Failed" : undefined;
  };
  const docker = saved && result ? {
    verdict: dockerVerdict(saved.report), upgrade: result.upgrade, recordedAt: saved.recordedAt,
    requested: saved.report.to, installed: dockerInstalled,
    checks: command ? pairedChecks([command], [{
      name: command, before: dockerCheck("baseline " + command), after: dockerCheck("upgrade " + command),
    }], "Not run") : [],
    evidence: <>
      {!historicalEstimate && <h3>{result.headline}</h3>}
      <p>{result.upgrade}{saved.report.workspace && ` · ${saved.report.workspace}`}</p>
      <p>{result.tests}</p>
      {historicalEstimate ? <HistoricalEstimate headline={result.headline} basis={result.basis} /> : <p>{result.basis}</p>}
      {saved.report.error && <p>{saved.report.error}</p>}
      <RegressionEvidence verdict={dockerVerdict(saved.report)} checks={saved.report.checks.map(check => ({
        phase: check.name.startsWith("baseline ") ? "Before" : check.name.startsWith("upgrade ") ? "After" : "Setup",
        name: check.name.replace(/^(baseline|upgrade) /, ""), result: check.exit === 0 ? "Passed" : check.exit === null ? "Unverified" : "Failed",
        diagnostic: check.diagnostic,
      }))} />
      {saved.report.checks.map((check,i) => <details key={i}><summary>{check.name} · {check.exit === 0 ? "Passed" : "Failed"}</summary><pre>{check.diagnostic}</pre></details>)}
      <p>Local evidence folder <code>reports/project-trials/{saved.id}</code>{saved.report.changes.length > 0 && " · review proposal.diff for proposed changes."}</p>
      {saved.report.status === "project-tests-passed" && <p>After using the upgraded project, record its outcome with <code>npm run trial:outcome -- {saved.id} intact</code> or replace <code>intact</code> with <code>regression</code>.</p>}
    </>,
  } : undefined;
  const supportsTrial = scan.fileName === "package-lock.json" && scan.verifiedInput && scan.id;
  const supplemental = saved ? await localTrialEvidence(path.resolve("reports", "project-trials", saved.id)) : undefined;
  const parent = saved ? await savedParentComparison(path.resolve("reports", "project-trials", saved.id)) : undefined;
  return <section id="project-upgrade" className="panel project-scan-panel upgrade-panel" aria-labelledby="compatibility-title">
    <header className="upgrade-heading"><div><p className="section-kicker">UPGRADE TRIAL</p>
    <h2 id="compatibility-title">{scan.project}</h2></div>
      {supportsTrial && <a className="secondary-button" href={`/compare/${supportsTrial}`}>Compare candidates ↗</a>}
    </header>
    <section className="scan-file-choice" aria-labelledby="available-checks-title">
      <strong id="available-checks-title">Available checks for this project</strong>
      <span>Advisory scan available for <code>{scan.fileName}</code>.</span>
      {supportsTrial ? <span>
        <a href="#docker-trial">Local Docker</a> can run the project’s tests or build against the matched folder.
        GitHub Actions can run build, browser, and configured API or npm script checks when the repository has a matching Vite, Next.js, SvelteKit, or Astro workflow.
      </span> : <span>
        Live dashboard verification is unavailable for this scan. Dashboard trials require a fingerprinted npm <code>package-lock.json</code> v2 or v3.
        {scan.fileName === "package-lock.json" && " If this is a supported lockfile from an older scan, scan it again."}
      </span>}
      <a className="dashboard-help-link" href="/guide#trial">See trial requirements and CLI options</a>
    </section>
    {supportsTrial && parentSelection && <p className="trial-hint" role="status">
      Parent candidate selected · <code>{parentSelection.name}@{parentSelection.to}</code>. Review the settings and run a trial to see whether the transitive finding clears.
    </p>}
    {parent && <section id="parent-upgrade-evidence" className="local-results" aria-labelledby="parent-upgrade-title">
      <h3 id="parent-upgrade-title">Transitive advisory verification</h3>
      <p>{parent.metadata.name} {parent.from} → {parent.installed} · Local build and Playwright checks with disposable data</p>
      {parent.cleared && <p><strong>{parent.metadata.affected} · {parent.metadata.advisory} cleared</strong></p>}
      <UnifiedUpgradeEvidence requested={parent.metadata.target} installed={parent.installed}
        comparison={parent.comparison} checks={parent.checks}
        advisoryNote={parent.comparison.status === "incomplete" ? parent.comparison.reason : undefined} />
    </section>}
    {saved && supplemental && <section id="local-sign-in-evidence" className="local-results" aria-labelledby="local-sign-in-title">
      <h3 id="local-sign-in-title">Local sign-in and advisory verification</h3>
      <p>{saved.report.name} {saved.report.from} → {saved.report.to} · Playwright with a disposable backend database</p>
      <UnifiedUpgradeEvidence requested={saved.report.to} installed={dockerInstalled}
        comparison={supplemental.comparison}
        advisoryNote={supplemental.comparison.status === "incomplete" ? supplemental.comparison.reason : undefined}
        checks={supplemental.checks} />
    </section>}
    {supportsTrial
      ? <CiUpgradeForm key={scan.id} scanId={supportsTrial} saved={ciRun} settings={settings} suggestion={choices[0]} parentSelection={parentSelection} docker={docker} dockerExport={dockerExport}
        dockerHistory={saved?.previous.length ? saved.previous.map(attempt => <p key={attempt.id}>
          {compatibilityCopy(attempt.report).upgrade} · {dockerVerdict(attempt.report).title} · <code>reports/project-trials/{attempt.id}</code>
        </p>) : undefined} />
      : !local && <p>No upgrade was tested in this scan of {scan.fileName}.</p>}
    {local && <section id="local-verification-results" className="local-results" aria-labelledby="local-results-title">
      <h3 id="local-results-title">User-reported {local.script === "build" ? "build" : "test"} results</h3>
      <p>{local.name} → {local.to}</p>
      <dl>
        {([["Before upgrade", local.before], ["After upgrade", local.after]] as const).map(([label, outcome]) =>
          <div key={label}><dt>{label}</dt><dd data-outcome={outcome}>{outcome === "not run" ? "Not run" : outcome === "passed" ? "Passed" : "Failed"}</dd></div>)}
      </dl>
    </section>}
    {supportsTrial && <details id="docker-trial"><summary>Run an automated Docker trial</summary>
      <ProjectTrialForm key={scan.id} scanId={supportsTrial} digest={scan.digest} choices={choices} parentSelection={parentSelection} confirmed={Boolean(scan.direct)} />
    </details>}
    {scan.ecosystem === "npm" && <details>
      <summary>CLI instructions and percentage criteria</summary>
      <p>Choose a package and target version. From KAVACH, run a trial with the full project folder and Linux Docker available.</p>
      <code>npm run trial:project -- run &quot;&lt;project-folder&gt;&quot; &lt;package&gt; &lt;target-version&gt; --allow-container --run-project-tests</code>
      <p>The trial reports whether your tests pass before and after the upgrade. When both pass and at least three comparable earlier upgrade outcomes are recorded, it also shows the historical success rate.</p>
    </details>}
  </section>;
}
