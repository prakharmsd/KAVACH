"use client";

import { useEffect } from "react";

/** Checks local cache freshness on dashboard load; server refreshes at most once per day. */
export function CacheAutoRefresh() {
  useEffect(() => { void fetch("/api/advisories/refresh", { method: "GET", cache: "no-store" }).catch(() => undefined); }, []);
  return null;
}
