export function HistoricalEstimate({ headline, basis }: { headline: string; basis: string }) {
  return <details>
    <summary>Advanced</summary>
    <h3>Historical compatibility estimate</h3>
    <p><strong>{headline}</strong></p>
    <p>{basis}</p>
  </details>;
}
