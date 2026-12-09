import { offlineGo } from "@/core/go-offline";
import { createHash } from "node:crypto";
import { clearScanHistory, deleteStoredScan, listScanHistory, saveScanRecord } from "@/core/scan-history";
import { LockfileInputError, MAX_LOCKFILE_BYTES, scanDependencyFileText } from "@/core/upload-scan";

export const runtime = "nodejs";

async function readTextWithinLimit(request: Request): Promise<string> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_LOCKFILE_BYTES) throw new LockfileInputError("Dependency file exceeds the 8 MiB upload limit");
  if (!request.body) throw new LockfileInputError("No dependency file was received");

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytesRead = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > MAX_LOCKFILE_BYTES) {
        await reader.cancel();
        throw new LockfileInputError("Dependency file exceeds the 8 MiB upload limit");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function safeProjectName(value: string | null): string {
  const name = (value ?? "uploaded-project")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .slice(0, 80);
  return name || "uploaded-project";
}

export async function GET(): Promise<Response> {
  return Response.json({ scans: await listScanHistory() });
}

export async function DELETE(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)) return Response.json({ error: "Cross-origin requests are not accepted" }, { status: 403 }); }
    catch { return Response.json({ error: "Invalid request origin" }, { status: 403 }); }
  }
  const url = new URL(request.url);
  if (url.searchParams.get("all") === "true") { await clearScanHistory(); return Response.json({ deleted: "all" }); }
  const id = url.searchParams.get("id");
  if (!id || !(await deleteStoredScan(id))) return Response.json({ error: "Saved scan was not found" }, { status: 404 });
  return Response.json({ deleted: id });
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin) {
    const requestUrl = new URL(request.url);
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
    const requestHost = forwardedHost ?? request.headers.get("host") ?? requestUrl.host;
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
    const requestProtocol = forwardedProto ? `${forwardedProto}:` : requestUrl.protocol;
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== requestHost || originUrl.protocol !== requestProtocol) {
        return Response.json({ error: "Cross-origin scan requests are not accepted" }, { status: 403 });
      }
    } catch {
      return Response.json({ error: "Cross-origin scan requests are not accepted" }, { status: 403 });
    }
  }
  const contentType = request.headers.get("content-type")?.split(";")[0].trim();
  const fileName = request.headers.get("x-input-file") ?? "package-lock.json";
  if ((["package-lock.json", "packages.lock.json", "composer.lock", "npm-shrinkwrap.json"].includes(fileName) && contentType !== "application/json")
    || (["requirements.txt", "Cargo.lock", "go.sum"].includes(fileName) && contentType !== "text/plain")
    || !["package-lock.json", "packages.lock.json", "composer.lock", "npm-shrinkwrap.json", "requirements.txt", "Cargo.lock", "go.sum"].includes(fileName)) {
    return Response.json({ error: "Send npm, Composer and NuGet lockfiles as JSON, or requirements.txt, Cargo.lock, or go.sum as plain text" }, { status: 415 });
  }

  try {
    const lockText = await readTextWithinLimit(request);
    const targetName = safeProjectName(request.headers.get("x-project-name"));
    const report = fileName === "go.sum" && request.headers.get("x-go-offline") === "true"
      ? await offlineGo(lockText, targetName)
      : await scanDependencyFileText(fileName, lockText, targetName);
    const digest = fileName === "package-lock.json" ? createHash("sha256").update(lockText).digest("hex") : undefined;
    const root = digest ? JSON.parse(lockText)?.packages?.[""] : undefined;
    const direct = root ? [...new Set([...Object.keys(root.dependencies ?? {}), ...Object.keys(root.devDependencies ?? {})])] : undefined;
    const record = await saveScanRecord(report, fileName, undefined, digest, direct);
    return Response.json(record, { status: 201 });
  } catch (error) {
    const status = error instanceof LockfileInputError
      ? /maximum size|upload limit/i.test(error.message) ? 413 : 400
      : 500;
    const message = error instanceof Error ? error.message : "Could not complete the scan";
    return Response.json({ error: message }, { status });
  }
}
