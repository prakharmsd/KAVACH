"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const MAX_FILE_BYTES = 8 * 1024 * 1024;

interface ScanResponse {
  id?: string;
  error?: string;
}
interface CacheResponse extends ScanResponse { entries?: number; updatedAt?: string | null; diagnostics?: string[]; report?: { status: string; dataSource?: string; providerErrors?: string[] } }

export function ProjectScanForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submitScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    const form = new FormData(event.currentTarget);
    const file = form.get("lockfile");
    const projectName = String(form.get("projectName") ?? "").trim();
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose package-lock.json, requirements.txt, Cargo.lock, or go.sum to scan.");
      return;
    }
    if (!["package-lock.json", "requirements.txt", "Cargo.lock", "go.sum"].includes(file.name)) {
      setError("KAVACH currently supports package-lock.json, requirements.txt, Cargo.lock, and go.sum files.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("This dependency file is larger than the 8 MiB limit.");
      return;
    }
    if (!projectName) {
      setError("Add a project label so you can recognize this scan in history.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/scans", {
        method: "POST",
        headers: {
          "content-type": file.name === "package-lock.json" ? "application/json" : "text/plain",
          "x-project-name": projectName,
          "x-input-file": file.name,
        },
        body: file,
      });
      const result = await response.json() as ScanResponse;
      if (!response.ok || !result.id) {
        setError(result.error ?? "KAVACH could not scan that lockfile.");
        return;
      }
      setNotice("Scan saved locally. Opening its report…");
      formRef.current?.reset();
      window.location.assign(`/?scan=${encodeURIComponent(result.id)}#report`);
    } catch {
      setError("Could not reach the local KAVACH server. Check that it is still running.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshCache() {
    setError(""); setNotice("");
    const form = formRef.current ? new FormData(formRef.current) : null;
    const file = form?.get("lockfile");
    const projectName = String(form?.get("projectName") ?? "").trim();
    if (!(file instanceof File) || file.size === 0) { setError("Choose a dependency file before updating the local database."); return; }
    if (!["package-lock.json", "requirements.txt", "Cargo.lock", "go.sum"].includes(file.name)) { setError("KAVACH currently supports package-lock.json, requirements.txt, Cargo.lock, and go.sum files."); return; }
    if (file.size > MAX_FILE_BYTES) { setError("This dependency file is larger than the 8 MiB limit."); return; }
    if (!projectName) { setError("Add a project label before updating the local database."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/advisories/refresh", {
        method: "POST", headers: { "content-type": file.name === "package-lock.json" ? "application/json" : "text/plain", "x-project-name": projectName, "x-input-file": file.name }, body: file,
      });
      const result = await response.json() as CacheResponse;
      if (!response.ok) {
        const detail = result.diagnostics?.join(" ") ?? result.report?.providerErrors?.join(" ");
        setError([result.error ?? "Could not update the local advisory database.", detail].filter(Boolean).join(" "));
        return;
      }
      setNotice(`Local database updated from ${result.report?.dataSource ?? "online advisory sources"}. ${result.entries ?? 0} package/version records available${result.updatedAt ? ` · ${new Date(result.updatedAt).toLocaleString()}` : ""}.`);
      router.refresh();
    } catch { setError("Could not reach the local KAVACH server."); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel project-scan-panel" aria-labelledby="project-scan-title">
      <div className="panel-heading">
        <div>
          <p className="section-kicker">SCAN YOUR PROJECT</p>
          <h2 id="project-scan-title">Choose a dependency file</h2>
        </div>
        <span className="scan-input-mark" aria-hidden="true">DEPS</span>
      </div>
      <form ref={formRef} className="project-scan-form" onSubmit={submitScan}>
        <label className="project-name-field">
          <span>Project label</span>
          <input name="projectName" type="text" maxLength={80} placeholder="e.g. inventory-service" required />
        </label>
        <label className="lockfile-picker">
          <span className="picker-icon" aria-hidden="true">↑</span>
          <span><strong>Select a dependency file</strong><small>npm lockfile v2/v3, exact PyPI pins, Cargo.lock v3/v4, or Go go.sum · up to 8 MiB</small></span>
          <input name="lockfile" type="file" accept=".json,.txt,.lock,.sum,application/json,text/plain" required />
        </label>
        <div className="project-scan-actions">
          <p>Your dependency file stays local. Only package names and versions go to OSV; npm also has a Registry fallback. Go go.sum may retain older versions that are no longer selected. Successful scans refresh the local cache automatically.</p>
          <div className="scan-button-group"><button className="secondary-button" type="button" onClick={refreshCache} disabled={busy}>{busy ? "Updating…" : "Update local database"}</button>
            <button className="primary-button scan-submit" type="submit" disabled={busy}>{busy ? "Scanning…" : "Scan project"}<span aria-hidden="true">↗</span></button></div>
        </div>
      </form>
      {error && <p className="scan-feedback scan-error" role="alert">{error}</p>}
      {notice && <p className="scan-feedback scan-notice" role="status">{notice}</p>}
    </section>
  );
}
