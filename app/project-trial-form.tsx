"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { UpgradeChoice } from "@/core/upgrade-suggestions";
import type { CheckScript } from "@/core/project-check";
import { useRouter } from "next/navigation";

const checkOptions = {
  test: { label: "Project tests (npm test)", action: "Run Docker trial", consent: "this project's tests" },
  build: { label: "Build check (npm run build)", action: "Run build check", consent: "this project's build" },
  typecheck: { label: "Type check (npm run typecheck)", action: "Run type check", consent: "this project's type check" },
  lint: { label: "Lint check (npm run lint)", action: "Run lint check", consent: "this project's lint check" },
} satisfies Record<CheckScript, { label: string; action: string; consent: string }>;

export function ProjectTrialForm({ scanId, digest, choices, parentSelection, confirmed }: {
  scanId: string; digest?: string; choices: UpgradeChoice[]; parentSelection?: UpgradeChoice; confirmed: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [name, setName] = useState(parentSelection?.name ?? choices[0]?.name ?? "");
  const [version, setVersion] = useState(parentSelection?.to ?? choices[0]?.to ?? "");
  const [folder, setFolder] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [approved, setApproved] = useState(false);
  const [script, setScript] = useState<CheckScript>("test");
  const [inspection, setInspection] = useState<{ folder: string; workspace: string; checks: CheckScript[]; error?: string }>();
  const pathKey = "kavach:trial-folder:" + (digest ?? scanId);
  useEffect(() => {
    try { setFolder(sessionStorage.getItem(pathKey) ?? ""); } catch { /* Storage is optional. */ }
  }, [pathKey]);
  const folderPath = folder.trim().replace(/^"([^"]+)"$/, "$1");
  const selectedWorkspace = workspace.trim();
  useEffect(() => {
    if (!folderPath) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/project-trials", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "inspect", scanId, folder: folderPath, workspace: selectedWorkspace || undefined }), signal: controller.signal,
        });
        const result = await response.json() as { checks?: CheckScript[]; error?: string };
        if (controller.signal.aborted) return;
        const checks = response.ok ? result.checks ?? [] : [];
        setInspection({ folder: folderPath, workspace: selectedWorkspace, checks, error: result.error });
        setScript(current => checks.includes(current) ? current : checks[0] ?? "test");
      } catch {
        if (!controller.signal.aborted) setInspection({ folder: folderPath, workspace: selectedWorkspace, checks: [], error: "Could not inspect the project folder." });
      }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [folderPath, selectedWorkspace, scanId]);
  const verified = inspection?.folder === folderPath && inspection.workspace === selectedWorkspace ? inspection : undefined;
  const canRun = verified?.checks.includes(script) ?? false;
  const selected = choices.find(choice => choice.name === name);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!canRun || !approved) return;
    try { sessionStorage.setItem(pathKey, folderPath); } catch { /* Manual entry still works. */ }
    setBusy(true); setMessage("Running the Docker trial. This may take several minutes.");
    try {
      const response = await fetch("/api/project-trials", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ scanId, folder: folderPath, workspace: selectedWorkspace || undefined, name: fields.get("name"), to: fields.get("to"), approved: fields.has("approved"), script }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessage("Trial finished. Its results appear in this panel.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not reach the local dashboard.");
    } finally { setBusy(false); setApproved(false); }
  }
  return <form className="trial-form" onSubmit={submit}><fieldset disabled={busy}>
    <label className="project-name-field">Dependency<input list="trial-packages" name="name" value={name} onChange={e => {
      const next = e.target.value; setName(next); setVersion(choices.find(c => c.name === next)?.to ?? ""); setApproved(false);
    }} required placeholder="Enter a direct npm dependency" /></label>
    <datalist id="trial-packages">{choices.map(c => <option key={c.name} value={c.name} />)}</datalist>
    <label className="project-name-field">Target version<input name="to" value={version} onChange={e => { setVersion(e.target.value); setApproved(false); }} required placeholder="Enter an exact version" /></label>
    <p className="trial-hint">{selected?.to && version === selected.to ? "Target suggested from this scan’s advisories." : "Choose a newer exact version to test."} {!confirmed && "This older scan cannot confirm direct dependencies. Rescan to filter suggestions."}</p>
    <label className="project-name-field trial-folder">Local project folder<input name="folder" required value={folder} onChange={e => { setFolder(e.target.value); setApproved(false); }} placeholder="Paste the folder’s full path" />
      <small>In File Explorer, open the folder containing the scanned package-lock.json. Press <kbd>Alt+D</kbd>, then <kbd>Ctrl+C</kbd>, and paste the address here.</small></label>
    <label className="project-name-field trial-folder">npm workspace path (optional)
      <input value={workspace} maxLength={200} placeholder="packages/web" onChange={event => { setWorkspace(event.target.value); setApproved(false); }} />
      <small>Enter a workspace path relative to the folder containing the shared lockfile.</small>
    </label>
    {folderPath && <p className="trial-hint" role="status">{verified?.error ?? (verified
      ? verified.checks.length ? "Choose which project script to run before and after the upgrade." : "No test, build, typecheck, or lint script found in package.json."
      : "Checking package.json for available scripts…")}</p>}
    {verified && verified.checks.length > 0 && <label className="scan-file-choice"><span>Verification</span>
      <select value={script} onChange={e => {
        const check = verified.checks.find(option => option === e.target.value);
        if (check) setScript(check);
        setApproved(false);
      }}>
        {verified.checks.map(check => <option key={check} value={check}>{checkOptions[check].label}</option>)}
      </select></label>}
    {script === "build" && canRun && <p className="trial-hint">Build checks show whether the app compiles and bundles. A compatibility percentage requires project tests and recorded outcomes.</p>}
    {script === "typecheck" && canRun && <p className="trial-hint">Type checks can catch type errors before and after the upgrade. They do not exercise runtime behavior or provide a compatibility percentage.</p>}
    {script === "lint" && canRun && <p className="trial-hint">The same lint script runs on both versions. Use a configuration file supported by the project snapshot, such as eslint.config.mjs.</p>}
    <label className="trial-consent"><input type="checkbox" name="approved" required checked={approved} disabled={!canRun} onChange={e => setApproved(e.target.checked)} /> Allow Linux Docker to install dependencies and run {checkOptions[script].consent} for this trial.</label>
    <button type="submit" className="primary-button" disabled={busy || !canRun}>{busy ? "Trial running…" : checkOptions[script].action}</button>
    </fieldset>{message && <p role="status">{message}</p>}
  </form>;
}
