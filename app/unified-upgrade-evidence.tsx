import type { AdvisoryComparison } from "@/core/upgrade-advisories";
import { advisoryVerdict, type CheckPair } from "@/core/unified-verdict";

export function UnifiedUpgradeEvidence({ requested, installed, comparison, advisoryNote, checks, retry }: {
  requested: string;
  installed?: string;
  comparison?: AdvisoryComparison;
  advisoryNote?: string;
  checks: readonly CheckPair[];
  retry?: () => void;
}) {
  return <div className="unified-evidence">
    <section aria-label="Advisory fix">
      <h4>Advisory fix</h4>
      <p><strong>{advisoryVerdict(requested, installed, comparison)}</strong></p>
      <p>Requested <code>{requested}</code> · Installed {installed ? <code>{installed}</code> : "unverified"}</p>
      {comparison?.status === "complete" ? <>
        {comparison.source && <p>{comparison.source} · Installed lockfiles before and after</p>}
        {([["Cleared", comparison.cleared], ["Still present", comparison.remaining], ["Newly introduced", comparison.introduced]] as const).map(([label, items]) =>
          items.length ? <details key={label}><summary>{label} ({items.length})</summary>
            <ul>{items.map(item => <li key={item.name + ":" + item.id}>
              {item.name} · {item.id}{item.relationship && ` · ${item.relationship === "mixed" ? "direct and transitive" : item.relationship}`} · {item.before.join(", ") || "None"} → {item.after.join(", ") || "None"}
            </li>)}</ul>
          </details> : <p key={label}>{label} (0)</p>)}
      </> : <p>{advisoryNote}</p>}
      {retry && <button type="button" className="secondary-button" onClick={retry}>Recheck advisories</button>}
    </section>
    <section aria-label="Project checks">
      <h4>Project checks</h4>
      {checks.length ? <table>
        <thead><tr><th scope="col">Check</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
        <tbody>{checks.map(({ name, before, after }) => <tr key={name}>
          <th scope="row">{name}</th><td data-result={before}>{before}</td><td data-result={after}>{after}</td>
        </tr>)}</tbody>
      </table> : <p>No project checks were configured.</p>}
    </section>
  </div>;
}
