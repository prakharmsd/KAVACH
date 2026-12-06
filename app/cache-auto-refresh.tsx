"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Checks local cache freshness on dashboard load; server refreshes at most once per day. */
export function CacheAutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    void fetch("/api/advisories/refresh", { method: "GET", cache: "no-store" })
      .then((response) => { if (response.ok) router.refresh(); })
      .catch(() => undefined);
  }, [router]);
  return null;
}
