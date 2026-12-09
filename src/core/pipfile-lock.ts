import type { NpmLockedPackage } from "./npm-lock.ts";
import { normalizePythonName, pythonPackageName, pythonPackageVersion } from "./python-requirements.ts";

const packageFields = new Set(["version", "index", "hashes", "markers", "extras"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePipfileLock(text: string, maxPackages: number): NpmLockedPackage[] {
  const lock: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!isRecord(lock) || !isRecord(lock._meta) || lock._meta["pipfile-spec"] !== 6 || !isRecord(lock.default)) {
    throw new Error("Expected a Pipenv Pipfile.lock using spec 6 with a default dependency group");
  }
  const sources: unknown = lock._meta.sources;
  const source: unknown = Array.isArray(sources) && sources.length === 1 ? sources[0] : null;
  if (!isRecord(source) || typeof source.name !== "string" || !source.name || source.verify_ssl !== true ||
    (source.url !== "https://pypi.org/simple" && source.url !== "https://pypi.org/simple/")) {
    throw new Error("Pipfile.lock scanning requires a single public PyPI source with TLS verification");
  }

  const packages = new Map<string, NpmLockedPackage>();
  let entries = 0;
  for (const [groupName, group] of Object.entries(lock)) {
    if (groupName === "_meta") continue;
    if (!isRecord(group)) throw new Error("Pipfile.lock contains an invalid dependency group");
    for (const [rawName, record] of Object.entries(group)) {
      if (++entries > maxPackages) throw new Error(`Pipfile.lock exceeds the package limit of ${maxPackages}`);
      if (!pythonPackageName.test(rawName) || !isRecord(record) || Object.keys(record).some(key => !packageFields.has(key)) ||
        (record.index !== undefined && record.index !== source.name)) {
        throw new Error("Pipfile.lock contains an unsupported dependency source or entry");
      }
      const pin = record.version;
      if (typeof pin !== "string" || !pin.startsWith("==") || !pythonPackageVersion.test(pin.slice(2))) {
        throw new Error("Pipfile.lock contains a dependency without an exact version pin");
      }
      const name = normalizePythonName(rawName);
      const version = pin.slice(2);
      const key = `${name}\u0000${version}`;
      if (!packages.has(key)) packages.set(key, { name, version, ecosystem: "PyPI", path: `${groupName}/${name}` });
    }
  }
  if (!packages.size) throw new Error("Pipfile.lock contains no pinned packages");
  return [...packages.values()];
}
