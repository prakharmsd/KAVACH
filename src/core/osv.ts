import type { NpmLockedPackage } from "./npm-lock.ts";
import type { OsvVulnerability } from "./types.ts";

interface OsvVulnerabilityReference {
  id: string;
  modified?: string;
}

interface OsvBatchResult {
  vulns?: OsvVulnerabilityReference[];
  next_page_token?: string;
}

interface OsvBatchResponse {
  results?: OsvBatchResult[];
}

export interface PackageVulnerabilities {
  package: NpmLockedPackage;
  vulnerabilities: OsvVulnerability[];
}

export interface OsvClientOptions {
  fetcher?: typeof fetch;
  apiBase?: string;
  timeoutMs?: number;
}

const DEFAULT_API = "https://api.osv.dev/v1";
const BATCH_SIZE = 1000;
const DETAIL_CONCURRENCY = 8;

function packageKey(pkg: NpmLockedPackage): string {
  return `${pkg.ecosystem ?? "npm"}\u0000${pkg.name}\u0000${pkg.version}`;
}

async function readJson<T>(response: Response, description: string): Promise<T> {
  if (!response.ok) throw new Error(`${description} failed with HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function queryBatch(
  packages: NpmLockedPackage[],
  fetcher: typeof fetch,
  apiBase: string,
  timeoutMs: number,
): Promise<string[][]> {
  const vulnerabilitiesByPackage = packages.map(() => [] as string[]);
  let pending = packages.map((pkg, index) => ({ pkg, index, pageToken: undefined as string | undefined }));

  while (pending.length > 0) {
    const response = await fetcher(`${apiBase}/querybatch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        queries: pending.map(({ pkg, pageToken }) => ({
          package: { name: pkg.name, ecosystem: pkg.ecosystem ?? "npm" },
          version: pkg.version,
          ...(pageToken ? { page_token: pageToken } : {}),
        })),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await readJson<OsvBatchResponse>(response, "OSV batch query");
    if (!Array.isArray(body.results) || body.results.length !== pending.length) {
      throw new Error("OSV returned an unexpected batch response");
    }

    const nextPending: typeof pending = [];
    body.results.forEach((result, resultIndex) => {
      const query = pending[resultIndex];
      for (const vulnerability of result.vulns ?? []) {
        if (typeof vulnerability.id === "string") {
          vulnerabilitiesByPackage[query.index].push(vulnerability.id);
        }
      }
      if (result.next_page_token) {
        nextPending.push({ ...query, pageToken: result.next_page_token });
      }
    });
    pending = nextPending;
  }

  return vulnerabilitiesByPackage.map((ids) => [...new Set(ids)]);
}

async function fetchVulnerability(
  id: string,
  fetcher: typeof fetch,
  apiBase: string,
  timeoutMs: number,
): Promise<OsvVulnerability> {
  const response = await fetcher(`${apiBase}/vulns/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  return readJson<OsvVulnerability>(response, `OSV advisory ${id}`);
}

/** Queries OSV for supported ecosystem coordinates and hydrates advisory details. */
export async function scanOsvPackages(
  packages: NpmLockedPackage[],
  options: OsvClientOptions = {},
): Promise<PackageVulnerabilities[]> {
  const fetcher = options.fetcher ?? fetch;
  const apiBase = (options.apiBase ?? DEFAULT_API).replace(/\/$/, "");
  const timeoutMs = options.timeoutMs ?? 12_000;

  const uniquePackages = [...new Map(packages.map((pkg) => [packageKey(pkg), pkg])).values()];
  const idsByPackage: string[][] = [];
  for (let start = 0; start < uniquePackages.length; start += BATCH_SIZE) {
    const chunk = uniquePackages.slice(start, start + BATCH_SIZE);
    idsByPackage.push(...(await queryBatch(chunk, fetcher, apiBase, timeoutMs)));
  }

  const allIds = [...new Set(idsByPackage.flat())];
  const details = new Map<string, OsvVulnerability>();
  let nextDetail = 0;
  let detailError: unknown;
  const workers = Array.from({ length: Math.min(DETAIL_CONCURRENCY, allIds.length) }, async () => {
    while (detailError === undefined) {
      const index = nextDetail++;
      if (index >= allIds.length) return;
      const id = allIds[index];
      try {
        details.set(id, await fetchVulnerability(id, fetcher, apiBase, timeoutMs));
      } catch (error) {
        detailError = error;
      }
    }
  });
  await Promise.all(workers);
  if (detailError !== undefined) {
    throw detailError instanceof Error ? detailError : new Error("OSV advisory lookup failed");
  }

  return uniquePackages.map((pkg, index) => ({
    package: pkg,
    vulnerabilities: idsByPackage[index].flatMap((id) => {
      const detail = details.get(id);
      return detail ? [detail] : [];
    }),
  }));
}
