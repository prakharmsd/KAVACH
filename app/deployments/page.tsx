import { loadDeploymentReport } from "@/core/deployed-smoke-store";
import { KavachFooter } from "../kavach-footer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Deployment smoke evidence | KAVACH" };

const verdicts = { passed: "Both deployments passed", regression: "Regression detected", inconclusive: "Inconclusive" };
const outcomes = { passed: "Passed", failed: "Failed", unavailable: "Unavailable" };
const command = 'npm run --silent verify:deployment -- <baseline-url> <candidate-url> "<expected text>" --save';

export default async function DeploymentsPage() {
  const report = await loadDeploymentReport();
  return <main className="shell history-page">
    <header className="topbar">
      <a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span>KAVACH</a>
      <a className="secondary-button" href="/">Back to dashboard</a>
    </header>
    <section className="workspace-head history-page-heading">
      <div><h1>Deployment smoke evidence</h1><p>Compare one HTTP route across the baseline and candidate deployments.</p></div>
    </section>
    {report ? <section className="panel history-report" aria-labelledby="deployment-verdict">
      <h2 id="deployment-verdict">{verdicts[report.verdict]}</h2>
      <p>Recorded <time dateTime={report.generatedAt}>{new Date(report.generatedAt).toUTCString()}</time></p>
      <p>Expected response text <code>{report.expectedText}</code></p>
      {report.forbiddenText && <p>Forbidden response text <code>{report.forbiddenText}</code></p>}
      <div className="judge-options">
        {([["Baseline", report.before], ["Candidate", report.after]] as const).map(([label, check]) =>
          <section key={label} className="panel" style={{ overflowWrap: "anywhere" }}>
            <h3>{label}</h3>
            <p><strong>{outcomes[check.outcome]}</strong>{check.status !== undefined && ` · HTTP ${check.status}`}</p>
            <p><code>{check.url}</code></p>
            <p>{check.reason}</p>
          </section>)}
      </div>
      <p>This evidence covers the displayed route and response text. Check dependency versions and advisory clearance in the upgrade trial.</p>
    </section> : <section className="panel history-report"><h2>No deployment evidence saved</h2><p>Run the command below to record both checks.</p></section>}
    <section className="panel history-report">
      <h2>Record a comparison</h2>
      <p><code style={{ overflowWrap: "anywhere" }}>{command}</code></p>
    </section>
    <KavachFooter />
  </main>;
}
