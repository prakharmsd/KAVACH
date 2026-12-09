export type PackageEcosystem = "npm" | "PyPI" | "crates.io" | "Go" | "NuGet" | "Packagist" | "RubyGems";

export interface NpmLockedPackage {
  name: string;
  version: string;
  path: string;
  ecosystem?: PackageEcosystem;
}

type LockPackage = {
  name?: unknown;
  version?: unknown;
  link?: unknown;
};

type NpmLock = {
  lockfileVersion?: unknown;
  packages?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nameFromNodeModulesPath(packagePath: string): string | undefined {
  const parts = packagePath.split("/");
  const marker = parts.lastIndexOf("node_modules");
  if (marker < 0 || marker + 1 >= parts.length) return undefined;

  const first = parts[marker + 1];
  if (first.startsWith("@")) {
    const second = parts[marker + 2];
    return second ? `${first}/${second}` : undefined;
  }
  return first;
}

/** Read registry package coordinates from npm package-lock v2/v3 data. */
export function parseNpmLock(input: unknown): NpmLockedPackage[] {
  if (!isRecord(input)) throw new Error("Invalid package-lock.json: expected an object");

  const lock = input as NpmLock;
  if (lock.lockfileVersion !== 2 && lock.lockfileVersion !== 3) {
    throw new Error("Unsupported package-lock.json: lockfileVersion 2 or 3 is required");
  }
  if (!isRecord(lock.packages)) {
    throw new Error("Invalid package-lock.json: packages object is required");
  }

  const result: NpmLockedPackage[] = [];
  for (const [packagePath, rawPackage] of Object.entries(lock.packages)) {
    if (packagePath === "" || !packagePath.includes("node_modules/")) continue;
    if (!isRecord(rawPackage)) continue;

    const item = rawPackage as LockPackage;
    if (item.link === true || typeof item.version !== "string" || item.version.length === 0) {
      continue;
    }

    const name = typeof item.name === "string" ? item.name : nameFromNodeModulesPath(packagePath);
    if (!name) continue;

    result.push({ name, version: item.version, path: packagePath });
  }

  return result;
}
