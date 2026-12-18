"use client";

import { useState } from "react";
import { historyDocument } from "@/core/history-document";
import type { HistoryReport } from "@/core/local-history";

const views = ["Simple", "Detailed", "Technical"] as const;

export function TrialHistoryReport({ report }: { report: HistoryReport }) {
  const [view, setView] = useState<(typeof views)[number]>("Simple");
  const content = historyDocument(report, view === "Detailed");
  const paired = Boolean(report.pairedChecks?.length);
  return <>
    <div className="report-view-switch" role="group" aria-label="Report detail level">
      <span>Report view</span>{views.map(item => <button key={item} type="button" aria-pressed={view === item}
        className={view === item ? "view-selected" : undefined} onClick={() => setView(item)}>{item}</button>)}
    </div>
    {view === "Technical" ? <pre className="technical-report-json">{JSON.stringify(report.raw, null, 2)}</pre>
      : content.sections.filter(section => section.title !== "Evidence links" &&
        !(paired && (section.title === "Verification checks" || section.title.startsWith("Advisory comparison"))))
        .map(section => <section className="history-report-section" key={section.title}>
        <h2>{section.title}</h2><ul>{section.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
      </section>)}
    {view !== "Technical" && report.pairedChecks?.map(pair => <div key={pair.attempt} className="comparison-scroll">
      <table className="comparison-table">
        <caption>Before-and-after checks · Attempt {pair.attempt}</caption>
        <thead><tr><th scope="col">Check</th><th scope="col">Baseline</th><th scope="col">Candidate</th></tr></thead>
        <tbody>{pair.rows.map(row => <tr key={row.name}>
          <th scope="row">{row.name}</th><td>{row.baseline}</td><td>{row.candidate}</td>
        </tr>)}</tbody>
      </table>
    </div>)}
    {view !== "Technical" && paired && report.advisories?.map(advisory => {
      const title = advisory.attempt ? `Advisory comparison · Attempt ${advisory.attempt}` : "Advisory comparison";
      if (advisory.status === "incomplete") return <section key={title} className="history-report-section"><h2>{title}</h2><p>{advisory.reason}</p></section>;
      const groups = [["Cleared", advisory.cleared], ["Remaining", advisory.remaining], ["Introduced", advisory.introduced]] as const;
      return <div className="comparison-scroll" key={title}>
        <table className="comparison-table">
          <caption>{title}</caption>
          <thead><tr><th scope="col">Advisory</th><th scope="col">Change</th><th scope="col">Baseline affected versions</th><th scope="col">Candidate affected versions</th></tr></thead>
          <tbody>{groups.flatMap(([label, entries]) => entries.map(entry => <tr key={`${label}:${entry.name}:${entry.id}`}>
            <th scope="row">{entry.name} · {entry.id}</th><td>{label}</td>
            <td>{entry.before.join(", ") || "None reported"}</td><td>{entry.after.join(", ") || "None reported"}</td>
          </tr>))}</tbody>
        </table>
        <p>{groups.map(([label, entries]) => `${entries.length} ${label.toLowerCase()}`).join(" · ")}</p>
      </div>;
    })}
    {report.links?.length ? <section className="history-report-section"><h2>Evidence links</h2><ul>{report.links.map(link =>
      <li key={link.url}><a href={link.url}>{link.label} ↗</a></li>)}</ul></section> : null}
  </>;
}
