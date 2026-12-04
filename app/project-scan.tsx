"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const MAX_FILE_BYTES = 8 * 1024 * 1024;

interface ScanResponse {
  id?: string;
  error?: string;
}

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
      setError("Choose a package-lock.json file to scan.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("This lockfile is larger than the 8 MiB limit.");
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
          "content-type": "application/json",
          "x-project-name": projectName,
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
      router.push(`/?scan=${encodeURIComponent(result.id)}`);
      router.refresh();
    } catch {
      setError("Could not reach the local KAVACH server. Check that it is still running.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel project-scan-panel" aria-labelledby="project-scan-title">
      <div className="panel-heading">
        <div>
          <p className="section-kicker">SCAN YOUR PROJECT</p>
          <h2 id="project-scan-title">Choose an npm lockfile</h2>
        </div>
        <span className="scan-input-mark" aria-hidden="true">JSON</span>
      </div>
      <form ref={formRef} className="project-scan-form" onSubmit={submitScan}>
        <label className="project-name-field">
          <span>Project label</span>
          <input name="projectName" type="text" maxLength={80} placeholder="e.g. inventory-service" required />
        </label>
        <label className="lockfile-picker">
          <span className="picker-icon" aria-hidden="true">↑</span>
          <span><strong>Select package-lock.json</strong><small>npm lockfile v2 or v3 · up to 8 MiB</small></span>
          <input name="lockfile" type="file" accept=".json,application/json" required />
        </label>
        <div className="project-scan-actions">
          <p>Your lockfile stays local. Package names and versions go to OSV; if OSV is unavailable, the same coordinates go to the npm Registry fallback.</p>
          <button className="primary-button scan-submit" type="submit" disabled={busy}>{busy ? "Scanning…" : "Scan project"}<span aria-hidden="true">↗</span></button>
        </div>
      </form>
      {error && <p className="scan-feedback scan-error" role="alert">{error}</p>}
      {notice && <p className="scan-feedback scan-notice" role="status">{notice}</p>}
    </section>
  );
}
