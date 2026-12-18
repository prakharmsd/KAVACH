export function HistoricalEstimate({ headline, basis }: { headline: string; basis: string }) {
  return <details>
    <summary>Advanced</summary>
    <h3>Historical compatibility estimate</h3>
    <p><strong>{headline}</strong></p>
    <p>{basis}</p>
    <p>Earlier outcomes come from the same project or workspace, dependency, major-version transition, and test command. Each exact version pair counts once. A recorded regression takes precedence when a pair has multiple outcomes.</p>
  </details>;
}
