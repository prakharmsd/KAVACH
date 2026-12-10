import { loadLatestTrialReport } from "@/core/report-store";

export const dynamic = "force-dynamic";

export default async function UpgradeDemoPage() {
  const trial = await loadLatestTrialReport();
  const timestamp = Date.parse(trial?.generatedAt ?? "");
  const recordedAt = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
  const firstCheck = trial?.commands[0];
  const setupFailed = trial?.status === "failed" && trial.commands.length === 1 && firstCheck &&
    firstCheck.exitCode !== 0 && /^npm ci(?:\s|$)/.test(firstCheck.command);

  return <main className="shell">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Back to the KAVACH dashboard">
        <span className="brand-mark">K</span><span>KAVACH</span>
      </a>
    </header>
    <section className="workspace-head">
      <div><p className="section-kicker">BUNDLED EXAMPLE</p><h1>Controlled upgrade trial</h1></div>
      <a className="secondary-button" href="/">Back to dashboard</a>
    </section>
    <article className="panel trial-panel" aria-label="Saved upgrade demo result">
      {!trial ? <p className="trial-result-copy">No saved upgrade demo result. Run <code>npm run trial</code> to verify an upgrade on the bundled fixture.</p>
        : <div className="trial-results">
          <div className={`trial-result-status trial-${trial.status}`}>
            <strong>{setupFailed ? "Setup failed" : trial.status.toUpperCase()}</strong>
            {setupFailed ? <span>The bundled fixture dependencies could not be installed. No upgrade checks ran.</span>
              : trial.message && <span>{trial.message}</span>}
          </div>
          <p className="trial-result-copy">{trial.package.name} {trial.package.from} → {trial.package.to}</p>
          {recordedAt && <p className="trial-result-copy">Recorded <time dateTime={recordedAt}>{recordedAt.slice(0, 19).replace("T", " ")} UTC</time></p>}
          {trial.commands.length > 0 && <>
            <h2>Verification commands</h2>
            <ul className="check-list">{trial.commands.map((command, index) => <li key={`${command.command}-${index}`}>
              <span className={command.exitCode === 0 ? "check-pass" : "check-fail"}>{command.exitCode === 0 ? "✓" : "!"}</span>
              <code>{command.command}</code><small>{command.exitCode === 0 ? "Passed" : `Exit ${command.exitCode}`}</small>
            </li>)}</ul>
            <details className="trial-details"><summary>Captured command output</summary>{trial.commands.map((command, index) =>
              <pre key={index}>{command.command + " (exit " + command.exitCode + ")\n"}{command.stdout || "No stdout recorded."}{command.stderr ? "\n" + command.stderr : ""}</pre>)}</details>
          </>}
          {trial.baselineAudit && <p className="trial-result-copy">Before {trial.baselineAudit.status} · After {trial.afterAudit?.status ?? "unavailable"}</p>}
          {trial.diff && <details className="trial-details"><summary>Review dependency diff</summary><pre>{trial.diff}</pre></details>}
          {trial.prSummary && <details className="trial-details"><summary>PR summary</summary><pre>{trial.prSummary}</pre></details>}
        </div>}
    </article>
  </main>;
}
