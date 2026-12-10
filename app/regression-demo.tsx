import { readFile } from "node:fs/promises";
import path from "node:path";
import type { UpgradeVerdict } from "@/core/upgrade-verdict";

interface RegressionEvidence {
  name: string;
  from: string;
  to: string;
  recordedAt?: string;
  checks: { name: string; exit: number | null; diagnostic: string }[];
  verdict: UpgradeVerdict;
}

export async function RegressionDemo() {
  const evidence: RegressionEvidence | null = await readFile(path.resolve("reports", "regression-demo.json"), "utf8")
    .then(contents => JSON.parse(contents)).catch(() => null);
  const timestamp = Date.parse(evidence?.recordedAt ?? "");
  const recordedAt = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
  return <article id="regression-demo" className="panel trial-panel">
    <div className="panel-heading compact-heading"><div>
      <p className="section-kicker">CONTROLLED FIXTURE</p>
      <h2>Regression demo</h2>
    </div></div>
    {evidence ? <>
      <div className="upgrade-verdict" data-tone={evidence.verdict.tone}>
        <h3>{evidence.verdict.title}</h3>
        <p>{evidence.name} {evidence.from} → {evidence.to}</p>
        <p>{evidence.verdict.reason}</p>
      </div>
      {recordedAt && <p className="trial-result-copy">Recorded <time dateTime={recordedAt}>{recordedAt.slice(0, 19).replace("T", " ")} UTC</time></p>}
      <ul className="check-list">{evidence.checks.map(check => <li key={check.name}>
        <span className={check.exit === 0 ? "check-pass" : "check-fail"}>{check.exit === 0 ? "✓" : "!"}</span>
        <code>{check.name}</code><small>{check.exit === 0 ? "Passed" : check.exit === null ? "No exit status" : "Failed"}</small>
      </li>)}</ul>
      <details className="trial-details"><summary>Recorded output</summary>
        {evidence.checks.map(check => <pre key={check.name}>{check.name + "\n" + check.diagnostic}</pre>)}
      </details>
    </> : <p className="trial-result-copy">No saved regression demo result. Run <code>npm run demo:regression</code> to compare the fixture before and after a Lodash upgrade.</p>}
  </article>;
}
