import { loadHistoryReport } from "@/core/local-history";
import { historyDownload } from "@/core/history-download";
import { historyExportFormats } from "@/core/history-document";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return new Response("Open the local KAVACH dashboard to export a report.", { status: 403 });
  const format = historyExportFormats.find(item => item === url.searchParams.get("format"));
  if (!format) return new Response("Choose PDF, Word, Markdown, or JSON.", { status: 400 });
  const report = await loadHistoryReport(url.searchParams.get("key") ?? "");
  if (!report) return new Response("Saved report not found.", { status: 404 });
  const file = await historyDownload(report, format);
  return new Response(file.body, { headers: { "content-type": file.type,
    "content-disposition": `attachment; filename="${file.filename}"`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}
