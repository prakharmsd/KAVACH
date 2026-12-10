import { clearHistoryGroup, clearLocalHistory, deleteHistoryReport } from "@/core/local-history";

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || (origin && origin !== url.origin)) {
    return Response.json({ error: "Open the local dashboard to manage history." }, { status: 403 });
  }
  const key = url.searchParams.get("key");
  const group = url.searchParams.get("group");
  try {
    if (url.searchParams.get("all") === "true") { await clearLocalHistory(); return Response.json({ deleted: true }); }
    const deleted = key ? await deleteHistoryReport(key) : group ? await clearHistoryGroup(group) : false;
    return deleted ? Response.json({ deleted }) : Response.json({ error: "Saved history was not found." }, { status: 404 });
  } catch {
    return Response.json({ error: "Could not clear the saved history. Some results may already have been removed." }, { status: 500 });
  }
}
