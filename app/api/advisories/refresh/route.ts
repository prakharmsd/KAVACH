import { advisoryCacheStatus, cacheAdvisories, cachedPackageCoordinates, recordAutoRefreshAttempt, shouldAutoRefreshCache } from "@/core/advisory-cache";
import { scanNpmRegistryPackages } from "@/core/npm-audit";
import { scanOsvPackages } from "@/core/osv";
import { MAX_LOCKFILE_BYTES, LockfileInputError, scanDependencyFileText } from "@/core/upload-scan";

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
          const npmPackages = packages.filter((pkg) => !pkg.ecosystem || pkg.ecosystem === "npm");
          if (npmPackages.length === 0) throw new Error("OSV.dev is unavailable and no non-OSV fallback is configured for cached non-npm entries");
          const findings = await scanNpmRegistryPackages(npmPackages);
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
  if (!reader) throw new LockfileInputError("Choose a dependency file first");
  const decoder = new TextDecoder(); let bytes = 0; let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_LOCKFILE_BYTES) { await reader.cancel(); throw new LockfileInputError("Dependency file exceeds the 8 MiB upload limit"); }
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
  const fileName = request.headers.get("x-input-file") ?? "package-lock.json";
  const contentType = request.headers.get("content-type")?.split(";")[0].trim();
  if ((["package-lock.json", "packages.lock.json", "composer.lock", "npm-shrinkwrap.json"].includes(fileName) && contentType !== "application/json")
    || (["requirements.txt", "Cargo.lock", "go.sum"].includes(fileName) && contentType !== "text/plain")
    || !["package-lock.json", "packages.lock.json", "composer.lock", "npm-shrinkwrap.json", "requirements.txt", "Cargo.lock", "go.sum"].includes(fileName)) return Response.json({ error: "Send npm, Composer and NuGet lockfiles as JSON, or requirements.txt, Cargo.lock, or go.sum as plain text" }, { status: 415 });
  try {
    const name = (request.headers.get("x-project-name") ?? "uploaded-project").trim().slice(0, 80) || "uploaded-project";
    const report = await scanDependencyFileText(fileName, await readLockfile(request), name);
    if (report.status === "incomplete" || report.dataSource?.startsWith("Local advisory cache")) {
      const cache = await advisoryCacheStatus();
      const diagnostics = [...(report.providerErrors ?? [report.error ?? "Online advisory lookup failed."])];
      const ecosystem = report.ecosystem ?? "npm";
      const ecosystemCache = cache.ecosystems[ecosystem] ?? { entries: 0, updatedAt: null };
      diagnostics.push(ecosystemCache.entries === 0
        ? `The local ${ecosystem} exact-version cache is empty. It needs one successful online refresh before it can support offline scans.`
        : `The local ${ecosystem} exact-version cache has ${ecosystemCache.entries} package/version records; it may not cover every coordinate in this file.`);
      return Response.json({ error: "Online refresh failed; the local database was not updated.", diagnostics, report, ...cache }, { status: 503 });
    }
    if (!report.cacheUpdatedAt) return Response.json({ error: "Online advisories were reachable, but KAVACH could not save the updated local cache." }, { status: 500 });
    return Response.json({ report, ...(await advisoryCacheStatus()) });
  } catch (error) {
    const status = error instanceof LockfileInputError ? 400 : 500;
    return Response.json({ error: error instanceof Error ? error.message : "Could not update advisory cache" }, { status });
  }
}
