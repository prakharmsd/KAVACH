import semver from "semver";

export type PackageEcosystem = "npm" | "PyPI" | "crates.io" | "Go" | "NuGet" | "Packagist" | "RubyGems" | "Maven";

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

export function workspaceDependencyLocation(packages: Record<string, unknown>, name: string, workspace = "") {
  const segments = workspace.split("/").filter(Boolean);
  while (true) {
    const location = [...segments, "node_modules", name].join("/");
    if (Object.hasOwn(packages, location)) return location;
    if (!segments.length) return undefined;
    segments.pop();
  }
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

/** The legacy dependency tree is scan-only and restricted to public npm tarballs. */
export function parseLegacyNpmLock(input: unknown, maxPackages: number): NpmLockedPackage[] {
  if (!isRecord(input) || input.lockfileVersion !== 1 || !isRecord(input.dependencies)) {
    throw new Error("Expected a v1 npm lockfile with a dependencies object");
  }
  const packages: NpmLockedPackage[] = [];
  const pending = [{ prefix: "", entries: Object.entries(input.dependencies) }];
  for (const { prefix, entries } of pending) {
    for (const [name, entry] of entries) {
      if (packages.length >= maxPackages) throw new Error("Legacy npm lockfile exceeds the package limit");
      if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i.test(name) ||
        !isRecord(entry) || typeof entry.version !== "string" || semver.valid(entry.version) !== entry.version ||
        typeof entry.resolved !== "string" || !entry.resolved.startsWith(`https://registry.npmjs.org/${name}/-/`)) {
        throw new Error("Legacy npm lockfile contains an entry without a verified public registry version");
      }
      const location = `${prefix}node_modules/${name}`;
      if (location.length > 4096) throw new Error("Legacy npm lockfile nesting exceeds the supported path length");
      packages.push({ name, version: entry.version, path: location });
      if (entry.dependencies !== undefined) {
        if (!isRecord(entry.dependencies)) throw new Error("Invalid nested dependency entries in legacy npm lockfile");
        pending.push({ prefix: location + "/", entries: Object.entries(entry.dependencies) });
      }
    }
  }
  return packages;
}
