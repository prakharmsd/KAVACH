"use client";

import { useState, type FormEvent } from "react";

export function GitLabImportForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const report = data.get("report");
    const diff = data.get("diff");
    if (!(report instanceof File) || report.size + (diff instanceof File ? diff.size : 0) > 1024 * 1024) {
      setError("Choose a report and optional proposal diff totaling at most 1 MiB.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/history", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job: data.get("job"), report: await report.text(), diff: diff instanceof File && diff.size ? await diff.text() : undefined }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not import the GitLab artifacts.");
      window.location.assign("/history/" + encodeURIComponent(result.key));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not import the GitLab artifacts.");
    } finally { setBusy(false); }
  }

  return <details className="panel history-group">
    <summary>Import GitLab trial</summary>
    <form className="trial-form" onSubmit={submit}>
      <p>Extract the job artifacts and select the KAVACH report. The job URL and file hashes are saved locally.</p>
      <label className="project-name-field">GitLab job URL<input type="url" name="job" maxLength={500} required /></label>
      <label className="project-name-field">report.json<input type="file" name="report" accept=".json" required /></label>
      <label className="project-name-field">proposal.diff (optional)<input type="file" name="diff" accept=".diff,.patch,.txt" /></label>
      <button disabled={busy} className="primary-button">{busy ? "Importing…" : "Import trial"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </details>;
}
