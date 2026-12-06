import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NpmLockedPackage } from "./npm-lock.ts";
import type { PackageVulnerabilities } from "./osv.ts";
import type { OsvVulnerability } from "./types.ts";

interface CacheEntry {
  package: NpmLockedPackage;
  vulnerabilities: OsvVulnerability[];
  updatedAt: string;
  source: string;
}
interface CacheFile { schemaVersion: 1; entries: Record<string, CacheEntry>; lastAutoAttemptAt?: string; lastAutoError?: string }
export interface CacheLookup { packages: PackageVulnerabilities[]; updatedAt: string; sources: string[] }
export interface EcosystemCacheStatus { entries: number; updatedAt: string | null }
export interface AdvisoryCacheStatus {
  entries: number;
  updatedAt: string | null;
  ecosystems: Record<string, EcosystemCacheStatus>;
}

function defaultCachePath(): string { return path.join(process.cwd(), "reports", "advisory-cache.json"); }
let cacheWriteQueue: Promise<void> = Promise.resolve();
function serializeCacheWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = cacheWriteQueue.then(operation, operation);
  cacheWriteQueue = result.then(() => undefined, () => undefined);
  return result;
}
function key(pkg: NpmLockedPackage): string {
  return pkg.ecosystem && pkg.ecosystem !== "npm"
    ? `${pkg.ecosystem}\u0000${pkg.name}\u0000${pkg.version}`
    : `${pkg.name}\u0000${pkg.version}`;
}
function validCache(value: unknown): value is CacheFile {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<CacheFile>;
  return v.schemaVersion === 1 && typeof v.entries === "object" && v.entries !== null;
}
async function readCache(filePath: string): Promise<CacheFile> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
    return validCache(parsed) ? parsed : { schemaVersion: 1, entries: {} };
  } catch { return { schemaVersion: 1, entries: {} }; }
}
async function writeCache(cache: CacheFile, filePath: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(cache)}\n`, "utf8");
    await rename(temporary, filePath);
  } catch (error) { await unlink(temporary).catch(() => undefined); throw error; }
}

export async function cacheAdvisories(
  packages: PackageVulnerabilities[], source: string, filePath = defaultCachePath(),
): Promise<string> {
  return serializeCacheWrite(async () => {
    const cache = await readCache(filePath);
    const updatedAt = new Date().toISOString();
    for (const item of packages) cache.entries[key(item.package)] = { ...item, updatedAt, source };
    await writeCache(cache, filePath);
    return updatedAt;
  });
}

/** Requires a cached result for every unique coordinate; incomplete coverage never becomes a clean scan. */
export async function lookupCachedAdvisories(
  packages: NpmLockedPackage[], filePath = defaultCachePath(),
): Promise<CacheLookup | null> {
  const unique = [...new Map(packages.map((pkg) => [key(pkg), pkg])).values()];
  const cache = await readCache(filePath);
  const entries = unique.map((pkg) => cache.entries[key(pkg)]);
  if (entries.some((entry) => !entry || !Array.isArray(entry.vulnerabilities))) return null;
  const saved = entries as CacheEntry[];
  return {
    packages: unique.map((pkg, index) => ({ package: pkg, vulnerabilities: saved[index].vulnerabilities })),
    updatedAt: saved.map((entry) => entry.updatedAt).sort()[0] ?? new Date(0).toISOString(),
    sources: [...new Set(saved.map((entry) => entry.source))],
  };
}

export async function advisoryCacheStatus(filePath = defaultCachePath()): Promise<AdvisoryCacheStatus> {
  const cache = await readCache(filePath);
  const entries = Object.values(cache.entries);
  const ecosystems: Record<string, EcosystemCacheStatus> = {};
  for (const entry of entries) {
    const ecosystem = entry.package.ecosystem ?? "npm";
    const status = ecosystems[ecosystem] ?? { entries: 0, updatedAt: null };
    status.entries += 1;
    if (!status.updatedAt || entry.updatedAt > status.updatedAt) status.updatedAt = entry.updatedAt;
    ecosystems[ecosystem] = status;
  }
  return {
    entries: entries.length,
    updatedAt: entries.map((entry) => entry.updatedAt).sort().at(-1) ?? null,
    ecosystems,
  };
}

export async function cachedPackageCoordinates(filePath = defaultCachePath()): Promise<NpmLockedPackage[]> {
  const cache = await readCache(filePath);
  return Object.values(cache.entries).map((entry) => entry.package);
}

export async function shouldAutoRefreshCache(filePath = defaultCachePath(), now = Date.now()): Promise<boolean> {
  const cache = await readCache(filePath);
  const entries = Object.values(cache.entries);
  if (entries.length === 0) return false;
  const oldestUpdate = Math.min(...entries.map((entry) => Date.parse(entry.updatedAt) || 0));
  const lastAttempt = Date.parse(cache.lastAutoAttemptAt ?? "") || 0;
  const interval = 24 * 60 * 60 * 1000;
  return now - oldestUpdate >= interval && now - lastAttempt >= interval;
}

export async function recordAutoRefreshAttempt(error?: string, filePath = defaultCachePath()): Promise<void> {
  await serializeCacheWrite(async () => {
    const cache = await readCache(filePath);
    cache.lastAutoAttemptAt = new Date().toISOString();
    if (error) cache.lastAutoError = error;
    else delete cache.lastAutoError;
    await writeCache(cache, filePath);
  });
}
