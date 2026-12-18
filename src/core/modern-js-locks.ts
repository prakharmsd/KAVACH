import { parse as parseJsonc, type ParseError } from "jsonc-parser";
import semver from "semver";
import { parseDocument } from "yaml";
import type { NpmLockedPackage } from "./npm-lock.ts";

function mapping(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid lockfile mapping");
  return value as Record<string, unknown>;
}

function scanCoordinates(entries: [string, unknown][], limit: number, coordinate: (value: unknown) => string | null) {
  if (entries.length > limit) throw new Error("Lockfile exceeds the package limit");
  const packages = new Map<string, NpmLockedPackage>();
  let unsupportedSources = false;
  for (const [key, value] of entries) {
    const id = coordinate(value);
    if (id === null) continue;
    const match = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)@([^@/]+)$/i.exec(id);
    if (!match || semver.valid(match[2]) !== match[2]) {
      unsupportedSources = true;
      continue;
    }
    if (!packages.has(id)) packages.set(id, { name: match[1], version: match[2], path: `packages/${key}` });
  }
  return { packages: [...packages.values()], unsupportedSources };
}

export function parseYarnBerryLock(text: string, limit: number) {
  const document = parseDocument(text, { schema: "core", uniqueKeys: true });
  if (document.errors.length || document.warnings.length) throw new Error("Invalid or unsupported Yarn Berry YAML");
  const { __metadata, ...entries } = mapping(document.toJS({ maxAliasCount: 0 }));
  if (![4, 5, 6, 8, 10].includes(Number(mapping(__metadata).version))) {
    throw new Error("Unsupported Yarn Berry lockfile metadata version");
  }
  return scanCoordinates(Object.entries(entries), limit, value => {
    const entry = mapping(value);
    const resolution = entry.resolution;
    if (typeof resolution !== "string") return "";
    if (entry.linkType === "soft" && /@workspace:[^@]+$/.test(resolution)) return null;
    const match = /^((?:@[^/]+\/)?[^@]+)@npm:(.+)$/.exec(resolution);
    return entry.linkType === "hard" && match && match[2] === entry.version ? `${match[1]}@${match[2]}` : "";
  });
}

export function parseBunLock(text: string, limit: number) {
  const errors: ParseError[] = [];
  const value: unknown = parseJsonc(text.replace(/^\uFEFF/, ""), errors, { allowTrailingComma: true });
  if (errors.length) throw new Error("bun.lock is not valid JSON with comments");
  const lock = mapping(value);
  if (lock.lockfileVersion !== 2 && lock.lockfileVersion !== 1 && lock.lockfileVersion !== 0) {
    throw new Error("Expected text bun.lock version 0, 1, or 2");
  }
  return scanCoordinates(Object.entries(mapping(lock.packages)), limit, entry => {
    if (!Array.isArray(entry) || typeof entry[0] !== "string") return "";
    if (/@workspace:[^@]+$/.test(entry[0])) return null;
    return entry[1] === "" && typeof entry[3] === "string" && /^sha(?:1|256|384|512)-/.test(entry[3]) ? entry[0] : "";
  });
}
