import semver from "semver";
import { parseAllDocuments } from "yaml";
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

function parseGraph(lock: Record<string, unknown>, limit: number) {
  const version = Number(lock.lockfileVersion);
  const slashSeparated = version === 5.3 || version === 5.4;
  const legacy = slashSeparated || version === 6 || version === 6.1;
  const compact = version === 13;
  if (!legacy && version !== 9 && !compact) {
    throw new Error("Expected pnpm-lock.yaml format 5.3, 5.4, 6.0, 6.1, 9.0, or 13.0");
  }
  const entries = Object.entries(mapping(lock.packages ?? {}));
  const snapshots = mapping(lock.snapshots ?? {});
  const importers = mapping(lock.importers ?? {});
  if ([entries.length, Object.keys(snapshots).length, Object.keys(importers).length].some(count => count > limit)) {
    throw new Error("pnpm-lock.yaml exceeds the package limit");
  }

  const packages = new Map<string, NpmLockedPackage>();
  let unsupportedSources = usesUnsupportedReference(importers, true) || usesUnsupportedReference(snapshots, true) ||
    ((legacy || compact) && usesUnsupportedReference({ root: lock, ...mapping(lock.packages ?? {}) }, true));
  for (const [key, value] of entries) {
    const legacyKey = key.startsWith("/") ? key.slice(1) : "";
    const id = slashSeparated ? legacyKey.replace(/^((?:@[^/]+\/)?[^/]+)\/([^_()]+).*$/, "$1@$2")
      : legacy ? legacyKey.split("(", 1)[0] : key;
    const coordinate = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)@([^()]+)$/i.exec(id);
    const entry = mapping(value);
    const resolution = mapping(entry.resolution ?? {});
    const integrity = compact ? entry.integrity : resolution.integrity;
    const alternateSource = compact
      ? ["tarball", "resolution", "registry", "revision", "directory", "type", "source"].some(key => Object.hasOwn(entry, key))
      : Object.keys(resolution).some(key => key !== "integrity");
    if (!coordinate || semver.valid(coordinate[2]) !== coordinate[2] ||
      typeof integrity !== "string" || !integrity || alternateSource) {
      unsupportedSources = true;
      continue;
    }
    if (!packages.has(id)) packages.set(id, { name: coordinate[1], version: coordinate[2], path: `packages/${key}` });
  }
  return { packages, unsupportedSources, entryCount: entries.length };
}

export function parsePnpmLock(text: string, limit: number) {
  const documents = parseAllDocuments(text, { schema: "core", uniqueKeys: true });
  if (!documents.length || documents.length > 2 || documents.some(doc => doc.errors.length || doc.warnings.length)) {
    throw new Error("Invalid or unsupported pnpm YAML");
  }
  const packages = new Map<string, NpmLockedPackage>();
  let remaining = limit;
  let unsupportedSources = false;
  for (const document of documents) {
    const graph = parseGraph(mapping(document.toJS({ maxAliasCount: 0 })), remaining);
    remaining -= graph.entryCount;
    unsupportedSources ||= graph.unsupportedSources;
    for (const [id, entry] of graph.packages) if (!packages.has(id)) packages.set(id, entry);
  }
  return { packages: [...packages.values()], unsupportedSources };
}
