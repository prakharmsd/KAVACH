import { loadCandidateDemo, projectListCheck } from "@/core/candidate-demo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pick an upgrade | KAVACH" };

interface CandidateDemoPageProps {
  searchParams: Promise<{ candidate?: string | string[]; reveal?: string | string[] }>;
}

export default async function CandidateDemoPage({ searchParams }: CandidateDemoPageProps) {
  const [evidence, params] = await Promise.all([loadCandidateDemo(), searchParams]);
  const selected = evidence?.candidates.find(candidate => candidate.version === params.candidate);
  const revealed = selected && params.reveal === "1";

  return <main className="shell history-page judge-demo">
    <header className="topbar"><a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span><span>KAVACH</span></a>
      <a className="secondary-button" href="/">Back to dashboard</a></header>
    <section className="workspace-head history-page-heading">
      <div><h1>Pick an upgrade</h1><p>{evidence ? `Compare two ${evidence.dependency} upgrades for the same fixture workspace.` : "Try two upgrades against a sample workspace."}</p></div>
      {evidence && <p><strong>Recorded trial</strong> · <time dateTime={evidence.recordedAt}>{evidence.recordedAt.slice(0, 19).replace("T", " ")} UTC</time></p>}
    </section>
    {evidence ? <>
      <section className="panel judge-picker" aria-labelledby="candidate-picker-title">
        <div className="judge-panel-heading"><h2 id="candidate-picker-title">Choose a candidate</h2><p>Baseline · {evidence.dependency} {evidence.baseline.version}</p></div>
        <div className="judge-options">{evidence.candidates.map(candidate => <a key={candidate.version} className="judge-option"
          href={`/demo/candidates?${new URLSearchParams({ candidate: candidate.version })}#sign-in-check`}
          aria-current={selected?.version === candidate.version ? "true" : undefined}>
          <strong>{evidence.dependency} {candidate.version}</strong>
          <span>Build {candidate.build.toLowerCase()}</span>
          <span>{candidate.advisoriesCleared === null ? "Advisory clearance unverified" : `${candidate.advisoriesCleared} baseline ${candidate.advisoriesCleared === 1 ? "advisory" : "advisories"} cleared`}</span>
        </a>)}</div>
      </section>
      {selected && <section className="panel judge-check" id="sign-in-check" aria-labelledby="sign-in-title">
        <div className="judge-panel-heading"><h2 id="sign-in-title">{projectListCheck}</h2>
          <p>The fixture signs in with a sample identity, opens the active projects page, and checks that the expected projects appear.</p></div>
        {revealed ? <>
          <dl className="judge-check-results">
            <div><dt>Before · {evidence.baseline.version}</dt><dd data-result={evidence.baseline.projectList}>{evidence.baseline.projectList}</dd></div>
            <div><dt>After · {selected.version}</dt><dd data-result={selected.projectList}>{selected.projectList}</dd></div>
          </dl>
          <div className="upgrade-verdict" id="verdict" data-tone={selected.verdict.tone}>
            <h3>{selected.verdict.title}</h3><p>{selected.verdict.reason}</p>
          </div>
        </> : <a className="primary-button" href={`/demo/candidates?${new URLSearchParams({ candidate: selected.version, reveal: "1" })}#verdict`}>Reveal check and verdict</a>}
      </section>}
    </> : <section className="panel empty-state"><h2>No recorded candidate trial</h2>
      <p>Run <code>npm run demo:candidates</code> to record the fixture trial, then reload this page.</p></section>}
  </main>;
}
