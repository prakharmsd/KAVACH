import { readFile } from "node:fs/promises";
import { ciDiffFile } from "@/core/ci-advisory-evidence";
import { loadCiRun } from "@/core/ci-upgrade-store";
import { loadStoredScan } from "@/core/scan-history";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return new Response("Open KAVACH locally to download the diff.", { status: 403 });
  const scan = url.searchParams.get("scan") ?? "";
  const run = Number(url.searchParams.get("run"));
  const attempt = Number(url.searchParams.get("attempt"));
  try {
    const file = ciDiffFile(scan, run, attempt);
    const record = await loadCiRun(scan);
    if (!(await loadStoredScan(scan)) || !record || (record.id !== run && !record.previous.some(previous => previous.id === run))) {
      return new Response("No stored trial matches this diff.", { status: 404 });
    }
    return new Response(await readFile(file, "utf8"), { headers: {
      "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="kavach-${run}-attempt-${attempt}-dependency-diff.txt"`,
      "cache-control": "no-store", "x-content-type-options": "nosniff",
    } });
  } catch {
    return new Response("No verified dependency diff is available for this attempt.", { status: 404 });
  }
}
