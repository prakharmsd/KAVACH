import { loadStoredScan } from "@/core/scan-history";
import { npmParentCandidates } from "@/core/upgrade-suggestions";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const parent = params.get("parent") ?? "";
  if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(parent) || parent.length > 214) {
    return Response.json({ error: "Choose a public npm parent from a saved scan." }, { status: 400 });
  }
  const scan = await loadStoredScan(params.get("scan") ?? "");
  const path = params.get("path") ?? "";
  const guidance = scan?.report.npmGuidance;
  const parents = guidance && Object.hasOwn(guidance, path) ? guidance[path].registryParents : undefined;
  const installed = parents && Object.hasOwn(parents, parent) ? parents[parent] : undefined;
  if (!installed) return Response.json({ error: "This scan has no public npm registry pin for that parent." }, { status: 404 });
  try {
    const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(parent)}`, {
      headers: { accept: "application/vnd.npm.install-v1+json" }, redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok || !response.body) throw new Error("npm version lookup failed");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let raw = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8 * 1024 * 1024) { await reader.cancel(); throw new Error("Registry response too large"); }
      raw += decoder.decode(value, { stream: true });
    }
    const candidates = npmParentCandidates(installed, JSON.parse(raw + decoder.decode()));
    const canSelect = scan?.fileName === "package-lock.json" && Boolean(scan.lockDigest) && Boolean(scan.directPackages?.includes(parent));
    return Response.json({ installed, candidates, canSelect });
  } catch {
    return Response.json({ error: "Could not retrieve parent versions from npm Registry." }, { status: 502 });
  }
}
