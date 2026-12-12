"use client";

import { useState, type ReactNode } from "react";
import type { CandidateGroup, CandidateCheck, UpgradeCandidate } from "@/core/candidate-comparison";
import { smallestVerifiedUpgrade } from "@/core/candidate-comparison";
import { RegressionEvidence } from "../../regression-evidence";

function CheckResults({ checks }: { checks: CandidateCheck[] }) {
  if (!checks.length) return <p>No checks recorded</p>;
  const passed = checks.filter(check => check.result === "Passed").length;
  return <details><summary>{passed} of {checks.length} recorded checks passed</summary>
    <ul>{checks.map((check, index) => <li key={index}><strong>{check.result}</strong> · {check.name}</li>)}</ul>
  </details>;
}

function AdvisoryResults({ advisory }: Pick<UpgradeCandidate, "advisory">) {
  if (advisory?.status !== "complete") return <p>Unverified{advisory ? ` · ${advisory.reason}` : " · No verified advisory comparison was saved."}</p>;
  const categories = [["Cleared", advisory.cleared], ["Remaining", advisory.remaining], ["Introduced", advisory.introduced]] as const;
  return <><p>{advisory.source ?? "Recorded advisory source"}</p>{categories.map(([label, entries]) => entries.length ?
    <details key={label}><summary>{label} ({entries.length})</summary>
      <ul>{entries.map(item => <li key={`${item.name}:${item.id}`}>{item.name} · {item.id}</li>)}</ul>
    </details> : <p key={label}>{label} (0)</p>)}</>;
}

type ComparisonRow = { label: string; value: (candidate: UpgradeCandidate) => ReactNode };
const rows: ComparisonRow[] = [
  { label: "Verdict", value: candidate => <div className="comparison-verdict" data-tone={candidate.verdict.tone}>
    <strong>{candidate.verdict.title}</strong><p>{candidate.verdict.reason}</p>
    <RegressionEvidence verdict={candidate.verdict} checks={candidate.checks} />
  </div> },
  { label: "Versions", value: candidate => <>
    <p>Baseline · {candidate.baseline ?? "Unverified"}</p>
    <p>{candidate.resolved ? `Installed · ${candidate.resolved}` : `Requested · ${candidate.target} (installation unverified)`}</p>
  </> },
  { label: "Runner and coverage", value: candidate => <>
    <p><strong>{candidate.source}</strong></p><p>{candidate.context}</p><p>{candidate.verdict.coverage}</p>
  </> },
  { label: "Setup checks", value: candidate => <CheckResults checks={candidate.checks.filter(check => check.phase === "Setup")} /> },
  { label: "Before upgrade", value: candidate => <CheckResults checks={candidate.checks.filter(check => check.phase === "Before")} /> },
  { label: "After upgrade", value: candidate => <CheckResults checks={candidate.checks.filter(check => check.phase === "After")} /> },
  { label: "Advisory changes", value: candidate => <AdvisoryResults advisory={candidate.advisory} /> },
  { label: "Installed dependency changes", value: candidate => candidate.dependencyChanges ? candidate.dependencyChanges.length ?
    <details><summary>{candidate.dependencyChanges.length} {candidate.dependencyChanges.length === 1 ? "change" : "changes"}</summary><ul>{candidate.dependencyChanges.map((line, index) => <li key={index}><code>{line}</code></li>)}</ul></details>
    : <p>No resolved package changes</p> : <p>No saved lockfile diff</p> },
  { label: "Full evidence", value: candidate => <a className="secondary-button" href={candidate.reportHref}>Open saved trial ↗</a> },
];

export function CandidateTable({ groups }: { groups: CandidateGroup[] }) {
  const [dependency, setDependency] = useState(groups[0].name);
  const group = groups.find(item => item.name === dependency) ?? groups[0];
  return <>
    {groups.length > 1 && <label className="scan-file-choice comparison-package"><span>Dependency</span>
      <select value={group.name} onChange={event => setDependency(event.target.value)}>{groups.map(item =>
        <option key={item.name}>{item.name}</option>)}</select>
    </label>}
    <CandidateSelection key={group.name} group={group} />
  </>;
}

function CandidateSelection({ group }: { group: CandidateGroup }) {
  const [selected, setSelected] = useState(group.candidates.slice(0, 3).map(item => item.key));
  const candidates = group.candidates.filter(item => selected.includes(item.key));
  const mixed = candidates.length > 1 && candidates.some(item => !item.contextKey || item.contextKey !== candidates[0].contextKey);
  const smallest = smallestVerifiedUpgrade(candidates);
  return <>
    <fieldset className="panel candidate-selection"><legend>Versions to compare</legend>
      <p>Choose two or three versions. Each uses its most recent completed trial saved for this scan.</p>
      <div>{group.candidates.map(item => <label key={item.key}>
        <input type="checkbox" checked={selected.includes(item.key)} disabled={selected.length === 3 && !selected.includes(item.key)}
          onChange={event => setSelected(keys => event.target.checked ? [...keys, item.key].slice(0, 3) : keys.filter(key => key !== item.key))} />
        {item.target}
      </label>)}</div>
    </fieldset>
    {candidates.length < 2 ? <p role="status">Select at least two versions to show the comparison.</p> : <>
      {mixed && <p className="notice">The trials may have different source revisions, runners, or checks. Review the coverage for each candidate.</p>}
      {smallest && <div className="notice notice-success"><strong>Smallest verified upgrade · {smallest.target}</strong>
        <span>{smallest.dependencyChanges?.length} resolved dependency changes. Ranked among selected candidates with verified advisory clearance and passing checks.</span></div>}
      <div className="panel comparison-scroll" tabIndex={0} role="region" aria-label="Scrollable comparison table">
        <table className="comparison-table">
          <caption>{group.name} upgrade candidates</caption>
          <thead><tr><th scope="col">Evidence</th>{candidates.map(item => <th key={item.key} scope="col">{item.target}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th>{candidates.map(item =>
            <td key={item.key}>{row.value(item)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>}
  </>;
}
