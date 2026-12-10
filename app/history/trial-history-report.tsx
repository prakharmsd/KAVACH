"use client";

import { useState } from "react";
import { historyDocument } from "@/core/history-document";
import type { HistoryReport } from "@/core/local-history";

const views = ["Simple", "Detailed", "Technical"] as const;

export function TrialHistoryReport({ report }: { report: HistoryReport }) {
  const [view, setView] = useState<(typeof views)[number]>("Simple");
  const content = historyDocument(report, view === "Detailed");
  return <>
    <div className="report-view-switch" role="group" aria-label="Report detail level">
      <span>Report view</span>{views.map(item => <button key={item} type="button" aria-pressed={view === item}
        className={view === item ? "view-selected" : undefined} onClick={() => setView(item)}>{item}</button>)}
    </div>
    {view === "Technical" ? <pre className="technical-report-json">{JSON.stringify(report.raw, null, 2)}</pre>
      : content.sections.filter(section => section.title !== "Evidence links").map(section => <section className="history-report-section" key={section.title}>
        <h2>{section.title}</h2><ul>{section.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
      </section>)}
    {report.links?.length ? <section className="history-report-section"><h2>Evidence links</h2><ul>{report.links.map(link =>
      <li key={link.url}><a href={link.url}>{link.label} ↗</a></li>)}</ul></section> : null}
  </>;
}
