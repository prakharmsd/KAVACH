import { firstRecordedRegression, type CandidateCheck } from "@/core/candidate-comparison";
import type { UpgradeVerdict } from "@/core/upgrade-verdict";

type EvidenceCheck = CandidateCheck & { diagnostic?: string };

export function RegressionEvidence({ verdict, checks, logUrl }: {
  verdict: UpgradeVerdict; checks: readonly EvidenceCheck[]; logUrl?: string;
}) {
  const evidence = firstRecordedRegression(verdict, checks);
  if (!evidence) return null;
  return <section className="trial-evidence regression-evidence">
    <h4>First recorded regression</h4>
    <p>{evidence.before.name}</p>
    <dl className="judge-check-results">
      {([ ["Before upgrade", evidence.before], ["After upgrade", evidence.after] ] as const).map(([phase, result]) =>
        <div key={phase}><dt>{phase}</dt><dd data-result={result.result}>{result.result}</dd>
          {result.diagnostic?.trim() && <details><summary>Recorded output</summary><pre>{result.diagnostic}</pre></details>}
        </div>)}
    </dl>
    {logUrl && <a className="secondary-button" href={logUrl}>Open trial evidence ↗</a>}
  </section>;
}
