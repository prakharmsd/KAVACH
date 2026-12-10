import { listLocalHistory } from "@/core/local-history";
import { listScanHistory } from "@/core/scan-history";
import { ScanHistoryControls } from "../scan-history-controls";
import { HistoryDeleteButton } from "./history-delete-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Local history | KAVACH" };

export default async function LocalHistoryPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; view?: string | string[] }> }) {
  const params = await searchParams;
  const recent = params.view === "recent";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const [groups, savedScans] = await Promise.all([recent ? [] : listLocalHistory(), recent ? listScanHistory() : []]);
  const scans = savedScans.filter(scan => Date.parse(scan.generatedAt) >= performance.timeOrigin);
  const filter = query.toLocaleLowerCase();
  const shown = groups.map(group => ({ ...group, entries: group.entries.filter(entry =>
    !filter || `${entry.project} ${entry.kind} ${entry.title} ${entry.status}`.toLocaleLowerCase().includes(filter)),
  })).filter(group => group.entries.length > 0);

  return <main className="shell history-page">
    <header className="topbar"><a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span><span>KAVACH</span></a>
      <a className="secondary-button" href="/">Back to dashboard</a></header>
    <section className="workspace-head history-page-heading">
      <div><h1>Local history</h1><p>Scans and trial results saved by KAVACH on this machine.</p></div>
      {groups.length > 0 && <HistoryDeleteButton scope="all" value="true" label="Clear all history"
        confirmation="Delete all saved scans, demo results, and project trials from this machine? Clearing trials also removes their recorded outcomes from future compatibility estimates." />}
    </section>
    <nav className="history-views" aria-label="History views">
      <a href="/history" className="secondary-button" aria-current={recent ? undefined : "page"}>All saved results</a>
      <a href="/history?view=recent" className="secondary-button" aria-current={recent ? "page" : undefined}>Recent scans</a>
    </nav>
    {recent ? <section className="panel history-group" aria-labelledby="recent-scans-title">
      <header className="history-group-heading"><div><h2 id="recent-scans-title">Recent scans</h2><p>Up to 25 scans since this server started.</p></div></header>
      {scans.length > 0 ? <ScanHistoryControls scans={scans} nowMs={Date.now()} /> : <p>No scans in this server session. Earlier reports are in All saved results.</p>}
    </section> : groups.length > 0 ? <>
      <form className="history-search" method="get" action="/history">
        <label className="project-name-field">Find a project or report<input name="q" defaultValue={query} maxLength={150} /></label>
        <button type="submit" className="secondary-button">Search</button>
        {query && <a href="/history" className="secondary-button">Clear filter</a>}
      </form>
      {shown.length === 0 && <p>No saved results match your search.</p>}
      {shown.map(group => <section key={group.key} className="panel history-group">
        <header className="history-group-heading"><div><h2>{group.label}</h2><p>{group.entries.length} {group.entries.length === 1 ? "result" : "results"}</p></div>
          <HistoryDeleteButton scope="group" value={group.key} label={group.examples ? "Clear demos" : "Clear project"}
            confirmation={group.examples ? "Delete all saved bundled demo results?" : `Delete all saved scans and trials grouped under “${group.label}”? Recorded outcomes from these trials will no longer be used in future estimates.`} /></header>
        <ul className="history-entry-list">{group.entries.map(entry => <li key={entry.key} className="history-entry">
          <a href={`/history/${entry.key}`}><span className="history-entry-kind">{entry.kind}</span><strong>{entry.title}</strong></a>
          <span>{entry.status}</span><time dateTime={entry.recordedAt}>{entry.recordedAt.slice(0, 19).replace("T", " ")} UTC</time>
        </li>)}</ul>
      </section>)}
    </> : <section className="panel empty-state"><h2>No saved history</h2><p>Run a project scan or trial to see its report here.</p></section>}
  </main>;
}
