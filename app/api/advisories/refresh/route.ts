import { advisoryCacheStatus, cacheAdvisories, cachedPackageCoordinates, recordAutoRefreshAttempt, shouldAutoRefreshCache } from "@/core/advisory-cache";
import { scanNpmRegistryPackages } from "@/core/npm-audit";
import { scanOsvPackages } from "@/core/osv";
import { MAX_LOCKFILE_BYTES, LockfileInputError, scanNpmLockText } from "@/core/upload-scan";

export const runtime = "nodejs";

let automaticRefresh: Promise<void> | undefined;

export async function GET(): Promise<Response> {
  if (await shouldAutoRefreshCache()) {
    automaticRefresh ??= (async () => {
      const packages = await cachedPackageCoordinates();
      try {
        try {
          const findings = await scanOsvPackages(packages);
          await cacheAdvisories(findings, "OSV.dev");
        } catch {
          const findings = await scanNpmRegistryPackages(packages);
          await cacheAdvisories(findings, "npm Registry");
        }
        await recordAutoRefreshAttempt();
      } catch (error) {
        await recordAutoRefreshAttempt(error instanceof Error ? error.message : "Automatic advisory refresh failed");
      }
    })().finally(() => { automaticRefresh = undefined; });
    await automaticRefresh;
  }
  return Response.json(await advisoryCacheStatus());
}

async function readLockfile(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) throw new LockfileInputError("Choose a package-lock.json file first");
  const decoder = new TextDecoder(); let bytes = 0; let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_LOCKFILE_BYTES) { await reader.cancel(); throw new LockfileInputError("package-lock.json exceeds the 8 MiB upload limit"); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) return Response.json({ error: "Cross-origin requests are not accepted" }, { status: 403 }); }
    catch { return Response.json({ error: "Invalid request origin" }, { status: 403 }); }
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return Response.json({ error: "Send a package-lock.json file" }, { status: 415 });
  try {
    const name = (request.headers.get("x-project-name") ?? "uploaded-project").trim().slice(0, 80) || "uploaded-project";
    const report = await scanNpmLockText(await readLockfile(request), name);
    if (report.status === "incomplete" || report.dataSource?.startsWith("Local advisory cache")) {
      const cache = await advisoryCacheStatus();
      const diagnostics = [...(report.providerErrors ?? [report.error ?? "Online advisory lookup failed."])];
      diagnostics.push(cache.entries === 0
        ? "The local advisory cache is empty. It needs one successful online refresh before it can support offline scans."
        : `The local advisory cache has ${cache.entries} package/version records, but it does not cover every exact version in this lockfile.`);
      return Response.json({ error: "Online refresh failed; the local database was not updated.", diagnostics, report, ...cache }, { status: 503 });
    }
    if (!report.cacheUpdatedAt) return Response.json({ error: "Online advisories were reachable, but KAVACH could not save the updated local cache." }, { status: 500 });
    return Response.json({ report, ...(await advisoryCacheStatus()) });
  } catch (error) {
    const status = error instanceof LockfileInputError ? 400 : 500;
    return Response.json({ error: error instanceof Error ? error.message : "Could not update advisory cache" }, { status });
  }
}
