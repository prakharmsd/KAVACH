import { CompatibilityPanel } from "./compatibility-panel";
import { loadLatestReport } from "@/core/report-store";
import { hasSavedDashboardResults, listScanHistory, loadStoredScan } from "@/core/scan-history";
import { ProjectScanForm } from "./project-scan";
import { ScanHistoryControls } from "./scan-history-controls";
import { ReportViewToggle } from "./report-view-toggle";
import { CacheAutoRefresh } from "./cache-auto-refresh";
import { MakerProfile } from "./maker-profile";
import { advisoryCacheStatus } from "@/core/advisory-cache";
import { parentTrialChoice, type ParentTrialQuery } from "@/core/upgrade-suggestions";

export const dynamic = "force-dynamic";

function statusLabel(status: string): string {
  if (status === "clean") return "No known findings";
  if (status === "findings") return "Review required";
  return "Scan incomplete";
}

interface DashboardPageProps {
  searchParams: Promise<{ scan?: string | string[] } & ParentTrialQuery>;
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const params = await searchParams;
  const scanId = typeof params.scan === "string" ? params.scan : undefined;
  const [latestReport, history, hasSavedResults, cacheStatus] = await Promise.all([
    loadLatestReport(),
    listScanHistory(),
    hasSavedDashboardResults(),
    advisoryCacheStatus(),
  ]);
  const selectedScan = scanId ? await loadStoredScan(scanId) : null;
  const selectedParent = selectedScan ? parentTrialChoice(selectedScan, params) : undefined;
  const report = scanId ? selectedScan?.report ?? null : latestReport;
  const findingCount = report?.findings.reduce((sum, item) => sum + item.vulnerabilities.length, 0) ?? 0;
  const status = report?.status ?? "not-run";

  return (
    <main className="shell">
      <CacheAutoRefresh />
      <header className="topbar">
        <a className="brand" href="/" aria-label="Kavach home">
          <span className="brand-mark">K</span>
          <span>KAVACH</span>
        </a>
        <nav className="top-nav" aria-label="Main navigation">
          <a className="nav-active" href="#overview">Overview</a>
          <a href="#findings">Findings</a>
          {selectedScan ? <a href="#project-upgrade">Upgrade trial</a> : !scanId && <a href="#upgrade-trial">Bundled demos</a>}
        </nav>
        <div className="local-pill"><span className="live-dot" /> LOCAL AUDIT</div>
      </header>

      <section className="hero" id="overview">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> SECURITY UPGRADE WORKSPACE</p>
          <h1>Know what changes<br /><span>before you upgrade.</span></h1>
          <p className="hero-subtitle">A project-specific view of npm, PyPI, Rust crate, and Go module vulnerabilities, proposed fixes, and the evidence behind each decision.</p>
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
        <div className="workspace-actions">
          <a className="secondary-button" href="/history">History ↗</a>
          <div className={`status-chip status-${status}`}><span className="status-dot" />{report ? statusLabel(report.status) : "Waiting for first scan"}</div>
        </div>
      </section>

      <ProjectScanForm goCacheStatus={cacheStatus.ecosystems.Go ?? { entries: 0, updatedAt: null }} />

      {selectedScan && <CompatibilityPanel parentSelection={selectedParent} scan={{
        id: selectedScan.id, verifiedInput: Boolean(selectedScan.lockDigest), fileName: selectedScan.fileName, project: selectedScan.report.target.name, ecosystem: selectedScan.report.ecosystem,
        digest: selectedScan.lockDigest, direct: selectedScan.directPackages, findings: selectedScan.report.findings,
      }} />}

      {scanId && !selectedScan && <div className="notice notice-error"><strong>Saved scan not found</strong><span>It may have been deleted from local scan history.</span></div>}

      {(history.length > 0 || hasSavedResults) && <section className="panel scan-history-panel" aria-labelledby="scan-history-title">
        <div className="panel-heading"><div><h2 id="scan-history-title">Local history</h2></div><span className="count-pill">{history.length} {history.length === 1 ? "SCAN" : "SCANS"}</span></div>
        <ScanHistoryControls scans={history} currentId={scanId} nowMs={Date.now()} />
      </section>}

      {report?.status === "incomplete" && (
        <div className="notice notice-error"><strong>Scan incomplete</strong><span>{report.providerErrors?.join(" ") ?? report.error ?? "The scan could not finish. No clean result was inferred."}</span></div>
      )}
      {report?.status !== "incomplete" && report?.providerErrors && <div className="notice notice-warning"><strong>Showing saved local advisory data</strong><span>{report.providerErrors.join(" ")}</span></div>}
      {report?.status === "clean" && (
        <div className="notice notice-success"><strong>No known findings in this scan</strong><span>This result reflects the packages and {report.dataSource ?? "advisory data"} available at scan time; it is not a guarantee that the project is secure.</span></div>
      )}

      <section className="metric-grid" aria-label="Audit metrics">
        <article className="metric-card metric-primary">
          <div className="metric-label">LOCKED PACKAGES <span>01</span></div>
          <div className="metric-value">{report?.packagesScanned ?? "—"}</div>
          <div className="metric-foot">{report?.ecosystem ?? "npm"} package versions checked</div>
          <div className="metric-rail"><span style={{ width: report ? "100%" : "12%" }} /></div>
        </article>
        <article className="metric-card">
          <div className="metric-label">VULNERABLE PACKAGES <span>02</span></div>
          <div className="metric-value">{report?.vulnerablePackages ?? "—"}<small> packages</small></div>
          <div className="metric-foot">{findingCount} advisory {findingCount === 1 ? "finding" : "findings"}</div>
          <div className="metric-rail rail-amber"><span style={{ width: report ? `${Math.min(100, report.vulnerablePackages * 16)}%` : "8%" }} /></div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel findings-panel" id="findings">
          <div className="panel-heading" id="report">
            <div><p className="section-kicker">WHAT NEEDS ATTENTION</p><h2>Vulnerability findings</h2></div>
            <div className="workspace-actions"><span className="count-pill">{findingCount} TOTAL</span>
              {selectedScan && <a className="secondary-button" href={`/history/scan.${selectedScan.id}`}>Open saved report ↗</a>}</div>
          </div>
          <ReportViewToggle report={report} scanId={selectedScan?.id} direct={selectedScan?.directPackages} />
          <div className="panel-foot"><span>DATA SOURCE</span><strong>{report?.dataSource ?? "OSV.dev"}</strong><span className="foot-separator">/</span><span>SCAN TIME</span><strong>{report ? new Date(report.generatedAt).toLocaleString() : "Not run"}</strong>{report?.cacheUpdatedAt && <><span className="foot-separator">/</span><span>CACHE</span><strong>{new Date(report.cacheUpdatedAt).toLocaleString()}</strong></>}</div>
        </article>

        <aside className="side-column">
          {!scanId && <a className="secondary-button" href="/trials/latest">View saved CLI trial ↗</a>}
          {!scanId && <article id="upgrade-trial" className="panel trial-panel">
            <div className="panel-heading compact-heading"><h2>Bundled examples</h2></div>
            <div className="demo-links">
              <a className="secondary-button" href="/demo/upgrade">Open upgrade demo ↗</a>
              <a className="secondary-button" id="regression-demo" href="/demo/regression">Open regression demo ↗</a>
            </div>
          </article>}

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

      <footer className="footer"><span>KAVACH <span className="footer-dot">·</span> SAFE UPGRADE EVIDENCE</span><span>Built for maintainers, reviewed by humans.</span><MakerProfile /></footer>
    </main>
  );
}
