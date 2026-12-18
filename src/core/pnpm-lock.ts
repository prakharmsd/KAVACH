import semver from "semver";
import { parseDocument } from "yaml";
import type { NpmLockedPackage } from "./npm-lock.ts";

function mapping(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid pnpm lockfile mapping");
  return value as Record<string, unknown>;
}

const dependencyGroups = ["dependencies", "devDependencies", "optionalDependencies"];

function usesUnsupportedReference(entries: Record<string, unknown>, workspaceLinks: boolean) {
  return Object.values(entries).some(value => {
    const item = mapping(value);
    return dependencyGroups.some(group => Object.values(mapping(item[group] ?? {})).some(value => {
      const ref = typeof value === "string" ? value : mapping(value).version;
      if (typeof ref !== "string") return true;
      if (workspaceLinks && ref.startsWith("link:")) return false;
      return !/^(?:npm:)?(?:\/(?:@[^/]+\/)?[^/]+\/|(?:(?:@[^/@]+\/)?[^/@:]+@)?)\d/.test(ref) ||
        /\((?:file|git|https?):/.test(ref);
    }));
  });
}

export function parsePnpmLock(text: string, limit: number) {
  const document = parseDocument(text, { schema: "core", uniqueKeys: true });
  if (document.errors.length || document.warnings.length) throw new Error("Invalid or unsupported pnpm YAML");
  const lock = mapping(document.toJS({ maxAliasCount: 0 }));
  const slashSeparated = lock.lockfileVersion === "5.4" || lock.lockfileVersion === 5.4;
  const legacy = slashSeparated || lock.lockfileVersion === "6.0" || lock.lockfileVersion === 6;
  if (!legacy && lock.lockfileVersion !== "9.0" && lock.lockfileVersion !== 9) {
    throw new Error("Expected pnpm-lock.yaml format 5.4, 6.0, or 9.0");
  }
  const entries = Object.entries(mapping(lock.packages ?? {}));
  const snapshots = mapping(lock.snapshots ?? {});
  const importers = mapping(lock.importers ?? {});
  if ([entries.length, Object.keys(snapshots).length, Object.keys(importers).length].some(count => count > limit)) {
    throw new Error("pnpm-lock.yaml exceeds the package limit");
  }

  const packages = new Map<string, NpmLockedPackage>();
  let unsupportedSources = usesUnsupportedReference(importers, true) || usesUnsupportedReference(snapshots, true) ||
    (legacy && usesUnsupportedReference({ root: lock, ...mapping(lock.packages ?? {}) }, true));
  for (const [key, value] of entries) {
    const legacyKey = key.startsWith("/") ? key.slice(1) : "";
    const id = slashSeparated ? legacyKey.replace(/^((?:@[^/]+\/)?[^/]+)\/([^_()]+).*$/, "$1@$2")
      : legacy ? legacyKey.split("(", 1)[0] : key;
    const coordinate = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)@([^()]+)$/i.exec(id);
    const resolution = mapping(mapping(value).resolution ?? {});
    if (!coordinate || semver.valid(coordinate[2]) !== coordinate[2] ||
      typeof resolution.integrity !== "string" || !resolution.integrity ||
      Object.keys(resolution).some(key => key !== "integrity")) {
      unsupportedSources = true;
      continue;
    }
    if (!packages.has(id)) packages.set(id, { name: coordinate[1], version: coordinate[2], path: `packages/${key}` });
  }
  return { packages: [...packages.values()], unsupportedSources };
}
