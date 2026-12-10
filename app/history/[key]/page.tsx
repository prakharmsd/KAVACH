import { notFound } from "next/navigation";
import { loadHistoryReport } from "@/core/local-history";
import { historyExportFormats } from "@/core/history-document";
import { ReportViewToggle } from "../../report-view-toggle";
import { TrialHistoryReport } from "../trial-history-report";
import { HistoryDeleteButton } from "../history-delete-button";

export const dynamic = "force-dynamic";
const labels = { pdf: "PDF", docx: "Word", md: "Markdown", json: "JSON" };

export default async function LocalHistoryReportPage({ params }: { params: Promise<{ key: string }> }) {
  const report = await loadHistoryReport((await params).key);
  if (!report) notFound();
  return <main className="shell history-page">
    <header className="topbar"><a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span><span>KAVACH</span></a>
      <a className="secondary-button" href="/history">Back to history</a></header>
    <section className="workspace-head history-page-heading"><div>
      <p className="section-kicker">{report.kind}</p><h1>{report.project}</h1><p>{report.title} · {report.status}</p>
    </div><HistoryDeleteButton scope="key" value={report.key} label="Delete saved result" confirmation="Delete this saved result from local history?" returnToList /></section>
    <section className="panel history-downloads" aria-label="Download report">
      <span>Download report</span><div>{historyExportFormats.map(format => <a key={format} className="secondary-button"
        href={`/api/history/export?${new URLSearchParams({ key: report.key, format })}`} download>{labels[format]}</a>)}</div>
    </section>
    <article className="panel history-report">
      {report.scan ? <>
        <p className="history-scan-details">{report.summary} · <time dateTime={report.recordedAt}>{report.recordedAt.slice(0, 19).replace("T", " ")} UTC</time></p>
        <ReportViewToggle report={report.scan.report} scanId={report.scan.id} direct={report.scan.directPackages} />
        <p><a href={`/?scan=${report.scan.id}#project-upgrade`}>Open project trial controls ↗</a></p>
      </> : <TrialHistoryReport report={report} />}
    </article>
  </main>;
}
