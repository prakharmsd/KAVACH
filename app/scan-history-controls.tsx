"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ScanHistoryEntry } from "@/core/scan-history";

function timeAgo(value: string, nowMs: number): string {
  const seconds = Math.max(0, Math.floor((nowMs - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 30 * 86400) return `${Math.floor(seconds / 86400)}d ago`;
  return `${Math.floor(seconds / (30 * 86400))}mo ago`;
}
function utcLabel(value: string): string { return `${value.slice(0, 19).replace("T", " ")} UTC`; }

export function ScanHistoryControls({ scans, nowMs }: { scans: ScanHistoryEntry[]; nowMs: number }) {
  const router = useRouter(); const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  async function remove(id: string) {
    setBusy(id); setError("");
    try {
      const response = await fetch(`/api/scans?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not delete the saved scan.");
      router.refresh();
    } catch { setError("Could not delete the saved scan."); }
    finally { setBusy(""); }
  }
  return <>
    <div className="scan-history-list">{scans.map((scan) => <div className="scan-history-row" key={scan.id}>
      <a className="history-open" href={`/?scan=${encodeURIComponent(scan.id)}#report`} aria-label={`Open ${scan.targetName} report`}>
        <span className={`history-status history-${scan.status}`} aria-hidden="true" />
        <span className="history-main"><strong>{scan.targetName}</strong><small><time dateTime={scan.generatedAt} title={utcLabel(scan.generatedAt)}>{timeAgo(scan.generatedAt, nowMs)}</time> · {utcLabel(scan.generatedAt)} · {scan.packagesScanned} packages · {scan.vulnerablePackages} vulnerable</small></span>
      </a>
      <button className={`history-label history-label-${scan.status} history-open-button`} type="button" onClick={() => window.location.assign(`/?scan=${encodeURIComponent(scan.id)}#report`)}>{scan.status}</button>
      <button className="history-delete" type="button" aria-label={`Delete ${scan.targetName} scan`} title="Delete this scan" disabled={!!busy} onClick={() => void remove(scan.id)}>{busy === scan.id ? "…" : "×"}</button>
    </div>)}</div>
    {error && <p className="scan-feedback scan-error" role="alert">{error}</p>}
  </>;
}
