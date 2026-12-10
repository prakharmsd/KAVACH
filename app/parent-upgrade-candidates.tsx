"use client";

import { useState, type FormEvent } from "react";

export function ParentUpgradeCandidates({ scanId, location, parents }: { scanId: string; location: string; parents: string[] }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ parent: string; installed: string; canSelect?: boolean; candidates: { version: string; scope: string }[] }>();

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parent = String(new FormData(event.currentTarget).get("parent"));
    setBusy(true);
    setMessage("");
    setResult(undefined);
    try {
      const query = new URLSearchParams({ scan: scanId, path: location, parent });
      const response = await fetch(`/api/advisories/parent-versions?${query}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setResult({ parent, ...body });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not look up parent versions.");
    } finally { setBusy(false); }
  }

  return <details><summary>Find parent upgrades</summary>
    <form className="trial-form" onSubmit={inspect}>
      <label className="project-name-field">Direct parent <select name="parent" disabled={busy}>{parents.map(name => <option key={name}>{name}</option>)}</select></label>
      <button type="submit" className="secondary-button" disabled={busy}>{busy ? "Looking up versions…" : "Check npm Registry"}</button>
    </form>
    {message && <p role="alert">{message}</p>}
    {result && <div className="parent-candidate-results" aria-live="polite"><p>{result.parent} · installed {result.installed}</p>
      {result.candidates.length ? <><ul>{result.candidates.map(candidate => <li key={candidate.version}>
        <code>{candidate.version}</code> · {candidate.scope}
        {result.canSelect && <a className="secondary-button" aria-label={`Use ${result.parent} ${candidate.version} in upgrade trial`}
          href={`/?${new URLSearchParams({ scan: scanId, finding: location, parent: result.parent, target: candidate.version })}#project-upgrade`}>Use in upgrade trial ↗</a>}
      </li>)}</ul><p>Run a trial and check the upgraded lockfile to see whether the transitive advisory clears.</p>
        {!result.canSelect && <p>Prefilling a trial requires a matching saved npm scan and a supported direct dependency.</p>}</> : <p>No newer stable candidate found.</p>}
    </div>}
  </details>;
}
