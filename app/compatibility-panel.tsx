import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { compatibilityCopy, type CompatibilitySummary } from "@/core/compatibility-copy";
import type { UpgradeTrialReport } from "@/core/trial";
import { savedDashboardTrial, savedLocalVerification } from "@/core/dashboard-trial";
import { ProjectTrialForm } from "./project-trial-form";
import { CiUpgradeForm } from "./ci-upgrade-form";
import { loadCiProjectSettings, loadCiRun } from "@/core/ci-upgrade-store";
import { upgradeSuggestions } from "@/core/upgrade-suggestions";
import type { PackageScan } from "@/core/types";
import { dockerVerdict } from "@/core/upgrade-verdict";
import type { UpgradeReport } from "@/core/upgrade-report";

const title = "How likely is this upgrade to keep my project working?";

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

export async function CompatibilityPanel({ fixture, scan }: { fixture: UpgradeTrialReport | null; scan?: ScanContext }) {
  if (scan) {
    const saved = scan.id && scan.verifiedInput ? await savedDashboardTrial(scan.id) : null;
    const local = scan.id && scan.fileName === "package-lock.json" ? await savedLocalVerification(scan.id) : null;
    const choices = upgradeSuggestions(scan.findings ?? [], scan.direct);
    const ciRun = scan.id && scan.verifiedInput ? await loadCiRun(scan.id) : null;
    const settings = !ciRun && scan.id && scan.digest ? await loadCiProjectSettings(scan.digest, scan.id) : null;
    const result = saved && compatibilityCopy(saved.report);
    let dockerExport: UpgradeReport | undefined;
    if (saved) {
      const { report, id } = saved;
      const evidenceFolder = `reports/project-trials/${id}`;
      const diff = `${evidenceFolder}/proposal.diff`;
      const hasDiff = await access(path.resolve(diff)).then(() => true).catch(() => false);
      const verdict = dockerVerdict(report);
      dockerExport = {
        project: scan.project, dependency: report.name, from: report.from, to: report.to,
        targetVerified: report.changes.includes("package-lock.json"),
        verdict: verdict.tone === "inconclusive" ? { ...verdict, reason: "The Docker trial did not establish a successful comparison. See the local report for diagnostics." } : verdict,
        checks: report.checks.map(check => ({
          phase: check.name.startsWith("baseline ") ? "Before upgrade" : check.name.startsWith("upgrade ") ? "After upgrade" : "Trial",
          name: check.name.replace(/^(baseline|upgrade) /, ""),
          result: check.exit === 0 ? "Passed" : check.exit === null ? "No exit status" : "Failed",
        })),
        localEvidence: `${evidenceFolder}/report.json`,
        localDiff: hasDiff ? diff : undefined,
      };
    }
    const docker = saved && result ? {
      verdict: dockerVerdict(saved.report), upgrade: result.upgrade, recordedAt: saved.recordedAt,
      evidence: <>
        <h3>{result.headline}</h3><p>{result.upgrade}</p>
        <p>{result.tests} {result.basis}</p>
        {saved.report.error && <p>{saved.report.error}</p>}
        {saved.report.checks.map((check,i) => <details key={i}><summary>{check.name} · {check.exit === 0 ? "Passed" : "Failed"}</summary><pre>{check.diagnostic}</pre></details>)}
        <p>Local evidence folder <code>reports/project-trials/{saved.id}</code>{saved.report.changes.length > 0 && " · review proposal.diff for proposed changes."}</p>
        {saved.report.status === "project-tests-passed" && <p>After using the upgraded project, record its outcome with <code>npm run trial:outcome -- {saved.id} intact</code> or replace <code>intact</code> with <code>regression</code>.</p>}
      </>,
    } : undefined;
    const supportsTrial = scan.fileName === "package-lock.json" && scan.verifiedInput && scan.id;
    return <section id="project-upgrade" className="panel project-scan-panel upgrade-panel" aria-labelledby="compatibility-title">
      <header className="upgrade-heading"><div><p className="section-kicker">UPGRADE TRIAL</p>
      <h2 id="compatibility-title">{scan.project}</h2></div></header>
      {supportsTrial
        ? <CiUpgradeForm key={scan.id} scanId={supportsTrial} saved={ciRun} settings={settings} suggestion={choices[0]} docker={docker} dockerExport={dockerExport}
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
      {scan.fileName === "package-lock.json" && <div className="scan-file-choice">
        <strong>Choose where to run the upgrade checks</strong>
        <span>Automatic upgrade checks require Docker for local trials. A configured GitHub Actions workflow can run Vite builds and browser checks remotely. Vulnerability scanning works without Docker.</span>
        <span>A compatibility percentage also requires passing project tests and at least three comparable recorded upgrade outcomes.</span>
      </div>}
      {scan.fileName === "package-lock.json" && (scan.verifiedInput && scan.id ?
        <details><summary>Run an automated Docker trial</summary>
          <ProjectTrialForm key={scan.id} scanId={scan.id} digest={scan.digest} choices={choices} confirmed={Boolean(scan.direct)} />
        </details>
        : <p>To enable the Docker trial here, scan this project again. Older scans lack the lockfile fingerprint used to match the project folder.</p>)}
      {scan.ecosystem === "npm" && <details>
        <summary>CLI instructions and percentage criteria</summary>
        <p>Choose a package and target version. From KAVACH, run a trial with the full project folder and Linux Docker available.</p>
        <code>npm run trial:project -- run &quot;&lt;project-folder&gt;&quot; &lt;package&gt; &lt;target-version&gt; --allow-container --run-project-tests</code>
        <p>The trial reports whether your tests pass before and after the upgrade. When both pass and at least three comparable earlier upgrade outcomes are recorded, it also shows the historical success rate.</p>
      </details>}
    </section>;
  }
  let trial: CompatibilitySummary | undefined;
  let unreadable = false;
  try {
    trial = JSON.parse(await readFile(path.join(process.cwd(),"reports","latest-project-test.json"),"utf8"));
  } catch (error) {
    unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
  }
  const copy = trial && compatibilityCopy(trial);
  const tests = fixture?.commands.filter(command => command.command === "npm test") ?? [];
  const fixtureTests = tests.length === 2 && tests.every(command => command.exitCode === 0)
    ? "Both project test runs passed."
    : tests.length ? tests.filter(command => command.exitCode === 0).length + " of 2 planned project test runs passed."
    : "The fixture report records no completed project test runs.";
  return <section className="panel project-scan-panel" aria-labelledby="compatibility-title">
    <h2 id="compatibility-title">{title}</h2>
    {unreadable ? <p>The latest trial summary could not be read.</p> : <>
      {copy ? <p>{copy.upgrade}</p> : fixture && <p>Demo fixture · {fixture.package.name} {fixture.package.from} → {fixture.package.to}</p>}
      <h3>{copy?.headline ?? "Estimate pending"}</h3>
      <p>{copy?.basis ?? "An early success rate requires 3 comparable outcomes and passing baseline and upgrade tests."}</p>
      {(copy || fixture) && <p><strong>This trial:</strong> {copy?.tests ?? fixtureTests}</p>}
    </>}
  </section>;
}
