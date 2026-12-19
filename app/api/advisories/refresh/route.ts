import { readDependencyUpload } from "@/core/upload-body";
import { advisoryCacheStatus, cacheAdvisories, cachedPackageCoordinates, recordAutoRefreshAttempt, shouldAutoRefreshCache } from "@/core/advisory-cache";
import { scanNpmRegistryPackages } from "@/core/npm-audit";
import { scanOsvPackages } from "@/core/osv";
import { LockfileInputError, scanBunBinaryLock, scanDependencyFileText } from "@/core/upload-scan";
import { dependencyFileContentType, isPylockFileName } from "@/core/folder-scan";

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



export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) return Response.json({ error: "Cross-origin requests are not accepted" }, { status: 403 }); }
    catch { return Response.json({ error: "Invalid request origin" }, { status: 403 }); }
  }
  const fileName = request.headers.get("x-input-file") ?? "package-lock.json";
  const contentType = request.headers.get("content-type")?.split(";")[0].trim();
  if (!contentType || contentType !== dependencyFileContentType(fileName)) return Response.json({ error: "Send a supported dependency file as JSON or plain text. Send bun.lockb as binary data." }, { status: 415 });
  try {
    const name = (request.headers.get("x-project-name") ?? "uploaded-project").trim().slice(0, 80) || "uploaded-project";
    const bytes = await readDependencyUpload(request);
    const report = fileName === "bun.lockb" ? await scanBunBinaryLock(bytes, name)
      : await scanDependencyFileText(fileName, new TextDecoder().decode(bytes), name);
    const partialRegistryRefresh = (isPylockFileName(fileName) || ["deno.lock", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb", "poetry.lock",
      "uv.lock", "gradle.lockfile", "buildscript-gradle.lockfile"].includes(fileName)) && report.cacheUpdatedAt;
    if ((report.status === "incomplete" && !partialRegistryRefresh) || report.dataSource?.startsWith("Local advisory cache")) {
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
