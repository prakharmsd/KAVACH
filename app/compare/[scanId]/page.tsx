import { notFound } from "next/navigation";
import { loadCandidateComparison } from "@/core/candidate-store";
import { CandidateTable } from "./candidate-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compare upgrade candidates | KAVACH" };

export default async function CompareCandidatesPage({ params }: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await params;
  const comparison = await loadCandidateComparison(scanId);
  if (!comparison) notFound();
  const trialLink = `/?scan=${scanId}#project-upgrade`;
  return <main className="shell history-page">
    <header className="topbar"><a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span><span>KAVACH</span></a>
      <a className="secondary-button" href={trialLink}>Back to upgrade trial</a></header>
    <section className="workspace-head history-page-heading"><div><p className="section-kicker">{comparison.project}</p>
      <h1>Compare upgrade candidates</h1>
      <p>Saved trial evidence from this npm lockfile scan on {comparison.recordedAt.slice(0, 10)}.</p></div></section>
    {comparison.groups.length ? <CandidateTable groups={comparison.groups} /> : <section className="panel empty-state">
      <h2>More trial evidence needed</h2>
      <p>{comparison.verifiedInput ? "Run two different target versions of the same dependency from this scan. Open the trial to save any completed GitHub Actions checks locally."
        : "Rescan the project's package-lock.json to capture the baseline fingerprint before running trials."}</p>
      <a className="secondary-button" href={trialLink}>Open upgrade trials ↗</a>
    </section>}
  </main>;
}
