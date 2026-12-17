import { clearHistoryGroup, clearLocalHistory, deleteHistoryReport } from "@/core/local-history";
import { GitLabImportError, GITLAB_IMPORT_LIMIT, importGitLabTrial } from "@/core/gitlab-import";

function localRequest(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return false;
  const host = request.headers.get("host");
  if (host && !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) return false;
  return !origin || origin === (host ? url.protocol + "//" + host : url.origin);
}

export async function POST(request: Request) {
  if (!localRequest(request)) return Response.json({ error: "Open the local dashboard to import history." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" || !request.body) {
    return Response.json({ error: "Send the GitLab artifact import as JSON." }, { status: 415 });
  }
  let bytes = 0;
  const bounded = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > 6 * GITLAB_IMPORT_LIMIT + 4096) throw new GitLabImportError("The upload is too large.");
      controller.enqueue(chunk);
    },
  }));
  try {
    const key = await importGitLabTrial(await new Response(bounded).json());
    return Response.json({ key }, { status: 201 });
  } catch (error) {
    if (error instanceof GitLabImportError || error instanceof SyntaxError) {
      return Response.json({ error: error instanceof GitLabImportError ? error.message : "The import body is not valid JSON." }, { status: 400 });
    }
    return Response.json({ error: "Could not save the GitLab trial." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  if (!localRequest(request)) {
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
