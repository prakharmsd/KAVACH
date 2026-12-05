"use client";

import { useState } from "react";
import { fixedVersionsFor } from "@/core/report";
import { buildRemediationDraft } from "@/core/remediation-draft";
import type { AuditReport, OsvVulnerability } from "@/core/types";

function severity(vulnerability: OsvVulnerability): string {
  return vulnerability.database_specific?.severity ?? vulnerability.severity?.[0]?.score ?? "Severity not provided";
}
function utcLabel(value: string): string { return `${value.slice(0, 19).replace("T", " ")} UTC`; }

export function ReportViewToggle({ report }: { report: AuditReport | null }) {
  const [view, setView] = useState<"simple" | "detailed" | "technical">("simple");
  const draft = report ? buildRemediationDraft(report) : null;
  function exportDraft() {
    if (!draft) return;
    const blob = new Blob([draft.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = draft.fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!report) return <div className="empty-state"><div className="empty-icon">⌕</div><h3>No audit report yet</h3><p>Run a dependency scan. OSV is supported for npm, PyPI, crates.io, and Go; npm also uses the npm Registry fallback if OSV is unavailable.</p><code>npm run scan -- fixtures/vulnerable-demo-app</code></div>;
  return <>
    <div className="report-view-switch" role="group" aria-label="Report detail level">
      <span>Report view</span>
      <button type="button" aria-pressed={view === "simple"} className={view === "simple" ? "view-selected" : ""} onClick={() => setView("simple")}>Simple</button>
      <button type="button" aria-pressed={view === "detailed"} className={view === "detailed" ? "view-selected" : ""} onClick={() => setView("detailed")}>Detailed</button>
      <button type="button" aria-pressed={view === "technical"} className={view === "technical" ? "view-selected" : ""} onClick={() => setView("technical")}>Technical</button>
      <button type="button" className="draft-export-button" onClick={exportDraft} disabled={!draft} title="Downloads advisory-backed recommendations as a local Markdown draft. No project files or GitHub branches are changed.">Export PR draft</button>
    </div>
    {view === "technical" ? <div className="simple-report" aria-live="polite"><h3>Raw technical record</h3><p>Full report payload, including scanner output and advisory metadata.</p><pre className="technical-report-json">{JSON.stringify(report, null, 2)}</pre></div>
      : view === "detailed" ? <div className="detailed-report" aria-live="polite">
        <div className="detailed-summary"><div><small>STATUS</small><strong>{report.status.toUpperCase()}</strong></div><div><small>PACKAGES CHECKED</small><strong>{report.packagesScanned}</strong></div><div><small>VULNERABLE PACKAGES</small><strong>{report.vulnerablePackages}</strong></div><div><small>DATA SOURCE</small><strong>{report.dataSource ?? "Unknown"}</strong></div><div><small>SCAN TIME (UTC)</small><strong>{utcLabel(report.generatedAt)}</strong></div>{report.cacheUpdatedAt && <div><small>CACHE UPDATED (UTC)</small><strong>{utcLabel(report.cacheUpdatedAt)}</strong></div>}</div>
        {report.providerErrors && <div className="detailed-warning"><strong>Provider/cache notes</strong><ul>{report.providerErrors.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
        <h3>Findings, fixes, and next steps</h3>
        {report.findings.length === 0 ? <p className="detailed-empty">{report.status === "clean" ? "No known advisory matched these exact package versions in this data snapshot. Keep dependencies current and rescan after updates." : "KAVACH could not verify all packages. Do not interpret this result as clean; restore provider access or populate the local cache, then scan again."}</p>
          : report.findings.map((item) => <section className="detailed-package" key={`${item.package.name}-${item.package.version}`}><h4>{item.package.name} <code>{item.package.version}</code></h4><p className="detailed-path">Lockfile location: <code>{item.package.path}</code></p>
            {item.vulnerabilities.map((vulnerability) => {
              const ecosystem = item.package.ecosystem ?? report.ecosystem ?? "npm";
              const fixed = fixedVersionsFor(vulnerability, item.package.name, item.package.version, ecosystem);
              const refs = (vulnerability.references ?? []).filter((ref) => ref.url);
              const affected = (vulnerability.affected ?? []).filter((entry) => (!entry.package?.name || entry.package.name === item.package.name) && (!entry.package?.ecosystem || entry.package.ecosystem === ecosystem));
              return <article className="detailed-advisory" key={vulnerability.id}><div className="detailed-advisory-head"><strong>{vulnerability.summary ?? vulnerability.id}</strong><span>{vulnerability.id} · {severity(vulnerability)}</span></div>
                {vulnerability.details && <p>{vulnerability.details}</p>}
                <dl><dt>Installed version</dt><dd>{item.package.version}</dd><dt>Affected versions recorded</dt><dd>{affected.map((entry) => entry.versions?.join(", ") || (entry.ranges?.length ? entry.ranges.map((range) => JSON.stringify(range.events ?? [])).join("; ") : "Not specified")).join("; ") || "Not specified"}</dd><dt>Fix information</dt><dd>{fixed.length ? `Advisory lists fixed version(s): ${fixed.join(", ")}` : "No fixed version was supplied by this advisory source."}</dd><dt>Suggested action</dt><dd>{fixed.length && ecosystem === "PyPI" ? `Review the upstream advisory and release notes, choose a compatible patched ${item.package.name} version, run your project checks, then rescan.` : fixed.length ? `Review release notes and compatibility, upgrade ${item.package.name} to ${fixed.join(" or ")}, run your project checks, then rescan.` : `Check the upstream advisory and package release history for a patched version. If none exists, consider removing or replacing this dependency, then rescan.`}</dd></dl>
                {refs.length > 0 && <div className="detailed-links">References: {refs.map((ref) => <a key={ref.url} href={ref.url} target="_blank" rel="noreferrer">{ref.url}</a>)}</div>}
              </article>;
            })}
          </section>)}
      </div> : report.findings.length === 0 ? <div className="empty-state compact-empty" aria-live="polite"><div className="empty-icon">{report.status === "clean" ? "✓" : "!"}</div><h3>{report.status === "clean" ? "No known vulnerabilities found" : "No findings available"}</h3><p>{report.status === "clean" ? `No known advisory matched these package versions in ${report.dataSource ?? "the selected data source"}. This is not a guarantee of security.` : "The scan did not return findings; check the scan status and provider messages above."}</p></div>
      : <div className="simple-report" aria-live="polite">
      <h3>{report.vulnerablePackages} {report.vulnerablePackages === 1 ? "package needs" : "packages need"} attention</h3>
      <p>These exact versions matched published security advisories. Review the fix suggestion and update safely.</p>
      {report.findings.map((item) => <div className="simple-finding" key={`${item.package.name}-${item.package.version}`}><strong>{item.package.name}</strong><span>Installed version: {item.package.version}</span><ul>{item.vulnerabilities.map((v) => { const ecosystem = item.package.ecosystem ?? report.ecosystem ?? "npm"; const fixed = fixedVersionsFor(v, item.package.name, item.package.version, ecosystem); const label = ecosystem === "PyPI" ? "Advisory fixed version(s)" : "Suggested fix"; return <li key={v.id}>{v.summary ?? v.id}{fixed.length > 0 ? ` · ${label}: ${fixed.join(", ")}` : " · No fix version recorded"}</li>; })}</ul></div>)}
    </div>}
  </>;
}
