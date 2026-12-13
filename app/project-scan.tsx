"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { dependencyFileContentType, dependencyFileNames, folderCandidates } from "@/core/folder-scan";

const MAX_FILE_BYTES = 8 * 1024 * 1024;

interface ScanResponse {
  id?: string;
  error?: string;
}
interface CacheResponse extends ScanResponse {
  entries?: number;
  updatedAt?: string | null;
  ecosystems?: Record<string, { entries: number; updatedAt: string | null }>;
  diagnostics?: string[];
  report?: { status: string; dataSource?: string; providerErrors?: string[] };
}
interface ProjectScanFormProps { goCacheStatus: { entries: number; updatedAt: string | null } }

export function ProjectScanForm({ goCacheStatus }: ProjectScanFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState("file");
  const [candidates, setCandidates] = useState<File[]>([]);
  const [choice, setChoice] = useState("");
  const [label, setLabel] = useState("");
  const folderFile = candidates.find(file => file.webkitRelativePath === choice);
  const needsFolderFile = mode === "folder" && !folderFile;

  async function submitScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (needsFolderFile) return;
    setError("");
    setNotice("");

    const form = new FormData(event.currentTarget);
    const file = mode === "folder" ? folderFile : form.get("lockfile");
    const projectName = String(form.get("projectName") ?? "").trim();
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose package-lock.json, npm-shrinkwrap.json, deno.lock, yarn.lock, packages.lock.json, composer.lock, Pipfile.lock, requirements.txt, Cargo.lock, Gemfile.lock, or go.sum to scan.");
      return;
    }
    if (!dependencyFileNames.has(file.name)) {
      setError("Choose a supported dependency file such as package-lock.json, deno.lock, or requirements.txt.");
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
          "content-type": dependencyFileContentType(file.name) ?? "text/plain",
          "x-project-name": projectName,
          "x-input-file": file.name,
          "x-go-offline": String(file.name === "go.sum" && form.has("offlineGo")),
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
    if (needsFolderFile) return;
    setError(""); setNotice("");
    const form = formRef.current ? new FormData(formRef.current) : null;
    const file = mode === "folder" ? folderFile : form?.get("lockfile");
    const projectName = String(form?.get("projectName") ?? "").trim();
    if (!(file instanceof File) || file.size === 0) { setError("Choose a dependency file before updating the local database."); return; }
    if (!dependencyFileNames.has(file.name)) { setError("Choose a supported dependency file such as package-lock.json, deno.lock, or requirements.txt."); return; }
    if (file.size > MAX_FILE_BYTES) { setError("This dependency file is larger than the 8 MiB limit."); return; }
    if (!projectName) { setError("Add a project label before updating the local database."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/advisories/refresh", {
        method: "POST", headers: { "content-type": dependencyFileContentType(file.name) ?? "text/plain", "x-project-name": projectName, "x-input-file": file.name }, body: file,
      });
      const result = await response.json() as CacheResponse;
      if (!response.ok) {
        const detail = result.diagnostics?.join(" ") ?? result.report?.providerErrors?.join(" ");
        setError([result.error ?? "Could not update the local advisory database.", detail].filter(Boolean).join(" "));
        return;
      }
      const refreshedStatus = file.name === "go.sum" ? result.ecosystems?.Go : undefined;
      const recordSummary = refreshedStatus
        ? `${refreshedStatus.entries} exact Go package/version records available${refreshedStatus.updatedAt ? ` · ${new Date(refreshedStatus.updatedAt).toLocaleString()}` : ""}`
        : `${result.entries ?? 0} package/version records available${result.updatedAt ? ` · ${new Date(result.updatedAt).toLocaleString()}` : ""}`;
      const coverage = result.report?.status === "incomplete" ? result.report.providerErrors?.join(" ") : undefined;
      setNotice(`Local database updated from ${result.report?.dataSource ?? "online advisory sources"}. ${recordSummary}.` + (coverage ? ` ${coverage}` : ""));
      router.refresh();
    } catch { setError("Could not reach the local KAVACH server."); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel project-scan-panel" aria-labelledby="project-scan-title">
      <div className="panel-heading">
        <div>
          <p className="section-kicker">SCAN YOUR PROJECT</p>
          <h2 id="project-scan-title">Scan a file or project folder</h2>
        </div>
        <span className="scan-input-mark" aria-hidden="true">DEPS</span>
      </div>
      <form ref={formRef} className="project-scan-form" onSubmit={submitScan}>
        <div className="scan-switch" role="group" aria-label="Scan from">{["file","folder"].map(option =>
          <button key={option} type="button" disabled={busy} aria-pressed={mode === option} onClick={() => {
            if (mode === option) return;
            setMode(option); setCandidates([]); setChoice(""); setError(""); setNotice("");
          }}>{option === "file" ? "Dependency file" : "Project folder"}</button>)}</div>
        <label className="project-name-field">
          <span>Project label</span>
          <input name="projectName" type="text" maxLength={80} value={label} onChange={event => setLabel(event.target.value)} placeholder="e.g. inventory-service" required />
        </label>
        {mode === "file" ? <label className="lockfile-picker">
          <span className="picker-icon" aria-hidden="true">↑</span>
          <span><strong>Select a dependency file</strong><small>npm lockfile/shrinkwrap, Yarn Classic, Deno npm pins, NuGet packages.lock.json, PHP composer.lock, Pipenv Pipfile.lock, exact PyPI pins, Cargo.lock v3/v4, Ruby Gemfile.lock, or Go go.sum · up to 8 MiB</small></span>
          <input name="lockfile" type="file" accept=".json,.txt,.lock,.sum,application/json,text/plain" required />
        </label> : <>
          <label className="lockfile-picker"><span><strong>Select a project folder</strong>
            <small>Choose the project folder that contains your dependency file, such as package-lock.json. KAVACH also checks its subfolders.</small></span>
            <input type="file" {...{ webkitdirectory: "" }} required disabled={busy} onChange={event => {
              const files = event.currentTarget.files;
              const matches = folderCandidates(files ?? []);
              const folderName = files?.[0]?.webkitRelativePath.split("/")[0];
              setCandidates(matches); setChoice(matches.length === 1 ? matches[0].webkitRelativePath : "");
              setError(matches.length ? "" : `No supported dependency file found in ${folderName ? "“" + folderName + "”" : "this folder"}. Choose the project root, usually one level above src. For npm, look for package-lock.json or npm-shrinkwrap.json.`);
              setNotice("");
              if (folderName) setLabel(folderName.slice(0, 80));
            }} />
          </label>
          {error && <p className="scan-feedback scan-error" role="alert">{error}</p>}
          {candidates.length === 1 && <div className="scan-file-choice" role="status">
            <span>Selected dependency file</span><strong>{candidates[0].webkitRelativePath}</strong>
          </div>}
          {candidates.length > 1 && <label className="scan-file-choice"><span>Dependency file to scan</span><select required value={choice} onChange={event => setChoice(event.target.value)}>
            <option value="">Choose a dependency file</option>
            {candidates.map(file => <option key={file.webkitRelativePath} value={file.webkitRelativePath}>{file.webkitRelativePath}</option>)}
          </select></label>}
        </>}
        <label><input type="checkbox" name="offlineGo" /> Scan Go files offline using the OSV archive (install with npm run db:go)</label>
        <div className="project-scan-actions">
          <p>Your dependency file stays local. Only package names and versions go to OSV; npm also has a Registry fallback. Go go.sum may retain older versions that are no longer selected. Successful scans refresh the local cache automatically.</p>
          <div className="scan-button-group"><button className="secondary-button" type="button" onClick={refreshCache} disabled={busy || needsFolderFile}>{busy ? "Updating…" : "Update local database"}</button>
            <button className="primary-button scan-submit" type="submit" disabled={busy || needsFolderFile}>{busy ? "Scanning…" : "Scan project"}<span aria-hidden="true">↗</span></button></div>
        </div>
      </form>
      <div className="offline-cache-status" aria-label="Go offline cache status">
        <div><strong>GO OFFLINE CACHE</strong><span>{goCacheStatus.entries} exact module/version results</span></div>
        <p>{goCacheStatus.updatedAt
          ? `Last Go cache update: ${new Date(goCacheStatus.updatedAt).toLocaleString()}. Dashboard visits check for refreshes at most once per day.`
          : "No Go versions are cached yet. Upload a go.sum and use Update local database while online."} Cached results cover only exact module versions previously checked. If OSV is unreachable, KAVACH can show complete cached findings, but marks the scan incomplete because cached data may be stale.</p>
      </div>
      {mode === "file" && error && <p className="scan-feedback scan-error" role="alert">{error}</p>}
      {notice && <p className="scan-feedback scan-notice" role="status">{notice}</p>}
    </section>
  );
}
