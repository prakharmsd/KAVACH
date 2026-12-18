import Image from "next/image";
import { formatUpgradeReport } from "@/core/upgrade-report";
import recording from "../../../fixtures/candidate-demo/replay.json";
import { loadCandidateDemo, projectListCheck, type CandidateDemoEvidence } from "@/core/candidate-demo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pick an upgrade | KAVACH" };

interface CandidateDemoPageProps {
  searchParams: Promise<{ candidate?: string | string[]; reveal?: string | string[]; mode?: string | string[] }>;
}

const bundled: CandidateDemoEvidence = recording as CandidateDemoEvidence;

export default async function CandidateDemoPage({ searchParams }: CandidateDemoPageProps) {
  const params = await searchParams;
  const localReport = params.mode === "replay" ? null : await loadCandidateDemo();
  const replay = params.mode === "replay" || (params.mode !== "local" && !localReport);
  const evidence = replay ? bundled : localReport;
  const selected = evidence?.candidates.find(candidate => candidate.version === params.candidate);
  const revealed = selected && params.reveal === "1";
  const mode: Record<string, string> = replay ? { mode: "replay" } : {};

  const sampleReport = replay && evidence && selected && revealed && formatUpgradeReport({
    project: "Recorded demo fixture",
    dependency: evidence.dependency,
    from: evidence.baseline.version,
    to: selected.version,
    verdict: selected.verdict,
    checks: [
      { phase: "Before upgrade", name: "Build", result: evidence.baseline.build },
      { phase: "Before upgrade", name: projectListCheck, result: evidence.baseline.projectList },
      { phase: "After upgrade", name: "Build", result: selected.build },
      { phase: "After upgrade", name: projectListCheck, result: selected.projectList },
    ],
    advisoryNote: selected.advisoriesCleared === null ? "Advisory clearance unverified in this recording."
      : `${selected.advisoriesCleared} baseline advisories cleared in this recording.`,
  });

  return <main className="shell history-page judge-demo">
    <header className="topbar"><a className="brand" href="/" aria-label="KAVACH home"><span className="brand-mark">K</span><span>KAVACH</span></a>
      <a className="secondary-button" href="/">Back to dashboard</a></header>
    <section className="workspace-head history-page-heading">
      <div><h1>Pick an upgrade</h1><p>{evidence ? `Compare two ${evidence.dependency} upgrades for the same fixture workspace.` : "Try two upgrades against a sample workspace."}</p></div>
      {evidence && <p><strong>{replay ? "Recorded demo" : "Recorded trial"}</strong> · <time dateTime={evidence.recordedAt}>{evidence.recordedAt.slice(0, 19).replace("T", " ")} UTC</time></p>}
    </section>
    <nav className="history-views" aria-label="Demo evidence source">
      <a className="secondary-button" href="/demo/candidates?mode=replay" aria-current={replay ? "page" : undefined}>Offline replay</a>
      <a className="secondary-button" href="/demo/candidates?mode=local" aria-current={replay ? undefined : "page"}>Local recording</a>
    </nav>
    {evidence ? <>
      <section className="panel judge-picker" aria-labelledby="candidate-picker-title">
        <div className="judge-panel-heading"><h2 id="candidate-picker-title">Choose a candidate</h2><p>Baseline · {evidence.dependency} {evidence.baseline.version}</p></div>
        <div className="judge-options">{evidence.candidates.map(candidate => <a key={candidate.version} className="judge-option"
          href={`/demo/candidates?${new URLSearchParams({ candidate: candidate.version, ...mode })}#sign-in-check`}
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
            {sampleReport && <a className="secondary-button" download={`kavach-recorded-${selected.version}.md`}
              href={`data:text/markdown;charset=utf-8,${encodeURIComponent(sampleReport)}`}>Download sample report</a>}
          </div>
          {evidence.frames && <section className="judge-screenshots" aria-labelledby="recorded-screenshots-title">
            <h3 id="recorded-screenshots-title">Recorded project-list screenshots</h3>
            <div className="judge-options">{([ ["Before", evidence.baseline], ["After", selected] ] as const).map(([label, run]) => {
              const frame = evidence.frames?.[run.version];
              if (!frame) return null;
              const screen = run.projectList === "Passed" ? "Active projects lists Roadmap and Site survey" : "Project list unavailable";
              return <figure key={label}>
                <figcaption>{label} · {evidence.dependency} {run.version}</figcaption>
                <Image src={frame.src} width={frame.width} height={frame.height} alt={screen} unoptimized />
              </figure>;
            })}</div>
          </section>}
        </> : <a className="primary-button" href={`/demo/candidates?${new URLSearchParams({ candidate: selected.version, reveal: "1", ...mode })}#verdict`}>Reveal check and verdict</a>}
      </section>}
    </> : <section className="panel empty-state"><h2>No recorded candidate trial</h2>
      <p>Run <code>npm run demo:candidates</code> to record the fixture trial, then reload this page.</p></section>}
  </main>;
}
