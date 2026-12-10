"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function HistoryDeleteButton({ scope, value, label, confirmation, returnToList = false }: {
  scope: "key" | "group" | "all"; value: string; label: string; confirmation: string; returnToList?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({ [scope]: value });
      const response = await fetch(`/api/history?${query}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Could not clear the saved history.");
      }
      if (returnToList) window.location.assign("/history");
      else router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not clear the saved history.");
    } finally { setBusy(false); }
  }

  return <div className="history-action">
    <button type="button" className="secondary-button" disabled={busy} onClick={() => void remove()}>{busy ? "Clearing…" : label}</button>
    {error && <p role="alert" className="scan-feedback scan-error">{error}</p>}
  </div>;
}
