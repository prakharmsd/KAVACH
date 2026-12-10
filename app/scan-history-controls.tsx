"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Entry { id: string; fileName: string; targetName: string; generatedAt: string; status: string; packagesScanned: number; vulnerablePackages: number }
function timeAgo(value: string, nowMs: number): string {
  const seconds = Math.max(0, Math.floor((nowMs - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 30 * 86400) return `${Math.floor(seconds / 86400)}d ago`;
  return `${Math.floor(seconds / (30 * 86400))}mo ago`;
}
function utcLabel(value: string): string { return `${value.slice(0, 19).replace("T", " ")} UTC`; }

export function ScanHistoryControls({ scans, currentId, nowMs }: { scans: Entry[]; currentId?: string; nowMs: number }) {
  const router = useRouter(); const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  async function remove(url: string, key: string) {
    if (key === "all" && !window.confirm("Delete all saved scans, demo results, and project trials from this machine? Clearing trials also removes their recorded outcomes from future compatibility estimates.")) return;
    setBusy(key); setError("");
    try {
      const response = await fetch(url, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not clear the saved results.");
      router.refresh();
      if (key === "all" || key === currentId) window.location.assign("/");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not clear the saved results."); }
    finally { setBusy(""); }
  }
  return <>
    <div className="history-list-heading"><span>Saved scans, demo runs, and the latest CLI trial</span><button className="text-action" type="button" disabled={!!busy} onClick={() => void remove("/api/scans?all=true", "all")}>{busy === "all" ? "Clearing…" : "Clear all history"}</button></div>
    <div className="scan-history-list">{scans.map((scan) => <div className={`scan-history-row${scan.id === currentId ? " scan-history-current" : ""}`} key={scan.id}>
      <a className="history-open" href={`/?scan=${encodeURIComponent(scan.id)}#report`} aria-label={`Open ${scan.targetName} report`}>
        <span className={`history-status history-${scan.status}`} aria-hidden="true" />
        <span className="history-main"><strong>{scan.targetName}</strong><small><time dateTime={scan.generatedAt} title={utcLabel(scan.generatedAt)}>{timeAgo(scan.generatedAt, nowMs)}</time> · {utcLabel(scan.generatedAt)} · {scan.packagesScanned} packages · {scan.vulnerablePackages} vulnerable</small></span>
      </a>
      <button className={`history-label history-label-${scan.status} history-open-button`} type="button" onClick={() => window.location.assign(`/?scan=${encodeURIComponent(scan.id)}#report`)}>{scan.status}</button>
      <button className="history-delete" type="button" aria-label={`Delete ${scan.targetName} scan`} title="Delete this scan" disabled={!!busy} onClick={() => void remove(`/api/scans?id=${encodeURIComponent(scan.id)}`, scan.id)}>{busy === scan.id ? "…" : "×"}</button>
    </div>)}</div>
    {error && <p className="scan-feedback scan-error" role="alert">{error}</p>}
  </>;
}
