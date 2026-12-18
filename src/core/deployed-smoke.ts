const maxResponseBytes = 1024 * 1024;

interface SmokeCheck {
  url: string;
  outcome: "passed" | "failed" | "unavailable";
  status?: number;
  reason: string;
}

function deploymentUrl(input: string): URL {
  const url = new URL(input);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Use HTTPS or loopback HTTP URLs without credentials, query strings, or fragments.");
  }
  return url;
}

async function check(url: URL, marker: string, request: typeof fetch, forbiddenText?: string): Promise<SmokeCheck> {
  const base = { url: url.href };
  let status: number | undefined;
  try {
    const response = await request(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    status = response.status;
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return { ...base, status, outcome: "failed", reason: "Expected a successful HTTP response with a body." };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = "";
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > maxResponseBytes) {
          return { ...base, status, outcome: "unavailable", reason: "Response exceeded 1 MiB." };
        }
        body += decoder.decode(chunk.value, { stream: true });
      }
    } finally {
      await reader.cancel();
    }
    body += decoder.decode();
    if (forbiddenText && body.includes(forbiddenText)) {
      return { ...base, status, outcome: "failed", reason: "Unexpected text found." };
    }
    const matched = body.includes(marker);
    return { ...base, status, outcome: matched ? "passed" : "failed", reason: matched ? "Expected text found." : "Expected text missing." };
  } catch {
    return { ...base, status, outcome: "unavailable", reason: "Request or response body could not be read within the check limits." };
  }
}

export async function compareDeployments(beforeUrl: string, afterUrl: string, marker: string, request = fetch, forbiddenText?: string) {
  const baseline = deploymentUrl(beforeUrl);
  const upgrade = deploymentUrl(afterUrl);
  if (baseline.href === upgrade.href || baseline.pathname !== upgrade.pathname) {
    throw new Error("Provide two different deployment URLs for the same route.");
  }
  if (!marker.trim() || marker.length > 512) throw new Error("Provide 1–512 characters of expected response text.");
  if (forbiddenText !== undefined && (!forbiddenText.trim() || forbiddenText.length > 512 || marker.includes(forbiddenText))) {
    throw new Error("Provide 1–512 characters of forbidden text that do not occur in the expected response text.");
  }

  const before = await check(baseline, marker, request, forbiddenText);
  const after = await check(upgrade, marker, request, forbiddenText);
  let verdict: "passed" | "regression" | "inconclusive" = "inconclusive";
  if (before.outcome === "passed" && after.outcome !== "unavailable") {
    verdict = after.outcome === "passed" ? "passed" : "regression";
  }
  return { schemaVersion: 1, generatedAt: new Date().toISOString(), expectedText: marker,
    ...(forbiddenText === undefined ? {} : { forbiddenText }), verdict, before, after };
}
