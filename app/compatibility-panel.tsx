import { readFile } from "node:fs/promises";
import path from "node:path";

interface CompatibilitySummary {
  project: string; name: string; to: string; status: string;
  testChecks: {passed:number; planned:number; percent:number | null};
  compatibility: {count:number; intact:number; percent:number | null};
}

export async function CompatibilityPanel() {
  let trial: CompatibilitySummary | undefined;
  try {
    trial = JSON.parse(await readFile(path.join(process.cwd(),"reports","latest-project-test.json"),"utf8")) as CompatibilitySummary;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return <section className="panel"><h3>Project upgrade compatibility</h3><p>The latest trial summary could not be read.</p></section>;
  }
  const estimate = trial?.compatibility;
  return <section className="panel project-scan-panel">
    <h3>Project upgrade compatibility</h3>
    {trial ? <>
      <p>{trial.project} · {trial.name} → {trial.to} · {trial.status}</p>
      <p><strong>{trial.testChecks.percent}% of planned test runs passed</strong> ({trial.testChecks.passed} of {trial.testChecks.planned}, baseline and upgraded project).</p>
      <p>{estimate?.percent != null ? <><strong>{estimate.percent}% estimated chance of remaining intact</strong> based on {estimate.intact} of {estimate.count} comparable upgrades marked intact by the maintainer.</>
        : trial.status === "project-tests-passed" ? <>Probability unavailable. {estimate?.count ?? 0} of 10 required comparable upgrade outcomes recorded.</>
        : <>Probability unavailable until both test runs pass and comparable outcomes are available.</>}</p>
    </> : <p>Run a project trial with <code>--allow-container --run-project-tests</code> to see baseline and upgrade test results. A probability estimate requires ten comparable outcomes recorded after actual upgrades.</p>}
  </section>;
}
