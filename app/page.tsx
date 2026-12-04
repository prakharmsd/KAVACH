import { loadLatestReport, loadLatestTrialReport } from "@/core/report-store";
import { listScanHistory, loadStoredScan } from "@/core/scan-history";
import { fixedVersionsFor } from "@/core/report";
import { ProjectScanForm } from "./project-scan";

export const dynamic = "force-dynamic";

function statusLabel(status: string): string {
  if (status === "clean") return "No known findings";
  if (status === "findings") return "Review required";
  return "Scan incomplete";
}

function severityLabel(vulnerability: { database_specific?: { severity?: string }; severity?: Array<{ score?: string }> }): string {
  return vulnerability.database_specific?.severity ?? vulnerability.severity?.[0]?.score ?? "Not provided";
}

interface DashboardPageProps {
  searchParams: Promise<{ scan?: string | string[] }>;
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const params = await searchParams;
  const scanId = typeof params.scan === "string" ? params.scan : undefined;
  const [latestReport, trial, history] = await Promise.all([
    loadLatestReport(),
    loadLatestTrialReport(),
    listScanHistory(),
  ]);
  const selectedScan = scanId ? await loadStoredScan(scanId) : null;
  const report = scanId ? selectedScan?.report ?? null : latestReport;
  const findingCount = report?.findings.reduce((sum, item) => sum + item.vulnerabilities.length, 0) ?? 0;
  const status = report?.status ?? "not-run";

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Kavach home">
          <span className="brand-mark">K</span>
          <span>KAVACH</span>
        </a>
        <nav className="top-nav" aria-label="Main navigation">
          <a className="nav-active" href="#overview">Overview</a>
          <a href="#findings">Findings</a>
          <a href="#upgrade-trial">Upgrade trial</a>
        </nav>
        <div className="local-pill"><span className="live-dot" /> LOCAL AUDIT</div>
      </header>

      <section className="hero" id="overview">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> SECURITY UPGRADE WORKSPACE</p>
          <h1>Know what changes<br /><span>before you upgrade.</span></h1>
          <p className="hero-subtitle">A project-specific view of npm vulnerabilities, proposed fixes, and the checks behind each decision.</p>
          <div className="hero-actions">
            <a className="primary-button" href="#findings">Review findings <span aria-hidden="true">↗</span></a>
            <span className="hero-note">Read-only scan · Human-reviewed changes</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="shield"><span>✓</span></div>
          <div className="art-caption"><span className="live-dot" /> VERIFY BEFORE MERGE</div>
        </div>
      </section>

      <section className="workspace-head">
        <div>
          <p className="section-kicker">AUDIT OVERVIEW</p>
          <h2>{report ? report.target.name : "Your workspace"}</h2>
        </div>
        <div className={`status-chip status-${status}`}><span className="status-dot" />{report ? statusLabel(report.status) : "Waiting for first scan"}</div>
      </section>

      <ProjectScanForm />

      {scanId && !selectedScan && <div className="notice notice-error"><strong>Saved scan not found</strong><span>It may have been deleted from local scan history.</span></div>}

      {history.length > 0 && <section className="panel scan-history-panel" aria-labelledby="scan-history-title">
        <div className="panel-heading"><div><p className="section-kicker">LOCAL HISTORY</p><h2 id="scan-history-title">Recent project scans</h2></div><span className="count-pill">{history.length} SAVED</span></div>
        <div className="scan-history-list">{history.map((scan) => <a className={`scan-history-row${scan.id === scanId ? " scan-history-current" : ""}`} href={`/?scan=${encodeURIComponent(scan.id)}`} key={scan.id}>
          <span className={`history-status history-${scan.status}`} aria-hidden="true" />
          <span className="history-main"><strong>{scan.targetName}</strong><small>{new Date(scan.generatedAt).toLocaleString()} · {scan.packagesScanned} packages · {scan.vulnerablePackages} vulnerable</small></span>
          <span className={`history-label history-label-${scan.status}`}>{scan.status}</span>
        </a>)}</div>
      </section>}

      {report?.status === "incomplete" && (
        <div className="notice notice-error"><strong>Scan incomplete</strong><span>{report.providerErrors?.join(" ") ?? report.error ?? "The scan could not finish. No clean result was inferred."}</span></div>
      )}
      {report?.status === "clean" && (
        <div className="notice notice-success"><strong>No known findings in this scan</strong><span>This result reflects the packages and OSV data available at scan time; it is not a guarantee that the project is secure.</span></div>
      )}

      <section className="metric-grid" aria-label="Audit metrics">
        <article className="metric-card metric-primary">
          <div className="metric-label">LOCKED PACKAGES <span>01</span></div>
          <div className="metric-value">{report?.packagesScanned ?? "—"}</div>
          <div className="metric-foot">npm package versions checked</div>
          <div className="metric-rail"><span style={{ width: report ? "100%" : "12%" }} /></div>
        </article>
        <article className="metric-card">
          <div className="metric-label">VULNERABLE PACKAGES <span>02</span></div>
          <div className="metric-value">{report?.vulnerablePackages ?? "—"}<small> packages</small></div>
          <div className="metric-foot">{findingCount} advisory {findingCount === 1 ? "finding" : "findings"}</div>
          <div className="metric-rail rail-amber"><span style={{ width: report ? `${Math.min(100, report.vulnerablePackages * 16)}%` : "8%" }} /></div>
        </article>
        <article className="metric-card">
          <div className="metric-label">UPGRADE TRIAL <span>03</span></div>
          <div className="metric-value metric-text">{trial?.status ?? "Not run"}</div>
          <div className="metric-foot">{trial ? `${trial.package.from} → ${trial.package.to}` : "No trial has been run"}</div>
          <div className="metric-rail rail-blue"><span style={{ width: trial ? "100%" : "8%" }} /></div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel findings-panel" id="findings">
          <div className="panel-heading">
            <div><p className="section-kicker">WHAT NEEDS ATTENTION</p><h2>Vulnerability findings</h2></div>
            <span className="count-pill">{findingCount} TOTAL</span>
          </div>
          {!report ? (
            <div className="empty-state">
              <div className="empty-icon">⌕</div>
              <h3>No audit report yet</h3>
              <p>Run an npm scan. KAVACH checks OSV first and uses the npm Registry advisory service if OSV is unavailable.</p>
              <code>npm run scan -- fixtures/vulnerable-demo-app</code>
            </div>
          ) : report.findings.length === 0 ? (
            <div className="empty-state compact-empty">
              <div className="empty-icon">✓</div>
              <h3>{report.status === "clean" ? "No known vulnerabilities found" : "No findings available"}</h3>
              <p>{report.status === "clean" ? `The packages in this lockfile had no matching advisories in ${report.dataSource ?? "OSV.dev"} at scan time.` : "The scan did not return findings; check the incomplete status above."}</p>
            </div>
          ) : (
            <div className="finding-list">
              {report.findings.flatMap((item) => item.vulnerabilities.map((vulnerability) => {
                const fixed = fixedVersionsFor(vulnerability, item.package.name);
                const severity = severityLabel(vulnerability);
                return (
                  <div className="finding-row" key={`${item.package.name}-${item.package.version}-${vulnerability.id}`}>
                    <div className="finding-icon">!</div>
                    <div className="finding-main">
                      <div className="finding-title"><strong>{item.package.name}</strong><span className="version-tag">{item.package.version}</span></div>
                      <p>{vulnerability.summary ?? vulnerability.details?.split("\n")[0] ?? "Advisory details are not available."}</p>
                      <div className="finding-meta"><span>{vulnerability.id}</span><span>·</span><span>{severity}</span>{fixed.length > 0 && <><span>·</span><span className="fixed-meta">Fix: {fixed.join(", ")}</span></>}</div>
                    </div>
                    <a className="detail-link" href={report.dataSource?.startsWith("npm Registry")
                      ? vulnerability.references?.find((reference) => reference.url)?.url ?? `https://osv.dev/vulnerability/${encodeURIComponent(vulnerability.id)}`
                      : `https://osv.dev/vulnerability/${encodeURIComponent(vulnerability.id)}`} target="_blank" rel="noreferrer">View advisory <span aria-hidden="true">↗</span></a>
                  </div>
                );
              }))}
            </div>
          )}
          <div className="panel-foot"><span>DATA SOURCE</span><strong>{report?.dataSource ?? "OSV.dev"}</strong><span className="foot-separator">/</span><span>SCAN TIME</span><strong>{report ? new Date(report.generatedAt).toLocaleString() : "Not run"}</strong></div>
        </article>

        <aside className="side-column">
          <article className="panel trial-panel" id="upgrade-trial">
            <div className="panel-heading compact-heading"><div><p className="section-kicker">DEMO FIXTURE TRIAL</p><h2>Upgrade trial</h2></div><span className="lock-icon">⌑</span></div>
            {!trial ? <div className="trial-empty">
              <div className="trial-step"><span>1</span><div><strong>Choose one finding</strong><small>One package per isolated trial</small></div></div>
              <div className="trial-connector" />
              <div className="trial-step"><span>2</span><div><strong>Run named checks</strong><small>Commands and results are recorded</small></div></div>
              <div className="trial-connector" />
              <div className="trial-step"><span>3</span><div><strong>Review the proposed diff</strong><small>No automatic merge to your project</small></div></div>
            </div> : <div className="trial-results">
              <div className={`trial-result-status trial-${trial.status}`}><strong>{trial.status.toUpperCase()}</strong><span>{trial.message ?? "Controlled fixture result recorded."}</span></div>
              <p className="trial-result-copy">{trial.package.name} {trial.package.from} → {trial.package.to} · source checkout untouched</p>
              <h3>Verification commands</h3>
              <ul className="check-list">{trial.commands.map((command, index) => <li key={`${command.command}-${index}`}><span className={command.exitCode === 0 ? "check-pass" : "check-fail"}>{command.exitCode === 0 ? "✓" : "!"}</span><code>{command.command}</code><small>{command.exitCode === 0 ? "passed" : `exit ${command.exitCode}`}</small></li>)}</ul>
              {trial.baselineAudit && <p className="trial-result-copy">Before: {trial.baselineAudit.status} · After: {trial.afterAudit?.status ?? "not available"}</p>}
              {trial.diff && <details className="trial-details"><summary>Review dependency diff</summary><pre>{trial.diff}</pre></details>}
              <details className="trial-details"><summary>PR summary</summary><pre>{trial.prSummary}</pre></details>
              {trial.commands.length > 0 && <details className="trial-details"><summary>Captured command output</summary>{trial.commands.map((command, index) => <pre key={index}>{command.command + " (exit " + command.exitCode + ")"}{"\n"}{command.stdout || "No stdout recorded."}{command.stderr ? "\n" + command.stderr : ""}</pre>)}</details>}
            </div>}
            <div className="trial-footer"><span className="shield-mini">✓</span><span>Proposed worktree only · human review required</span></div>
          </article>

          <article className="panel proof-panel">
            <p className="section-kicker">THE KAVACH STANDARD</p>
            <h2>Evidence over promises.</h2>
            <ul>
              <li><span>01</span> Scan state is explicit</li>
              <li><span>02</span> Diffs stay reviewable</li>
              <li><span>03</span> Passing checks are not a guarantee</li>
            </ul>
          </article>
        </aside>
      </section>

      <footer className="footer"><span>KAVACH <span className="footer-dot">·</span> SAFE UPGRADE EVIDENCE</span><span>Built for maintainers, reviewed by humans.</span></footer>
    </main>
  );
}
