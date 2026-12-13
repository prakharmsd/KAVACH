import semver from "semver";
import type { NpmLockedPackage } from "./npm-lock.ts";

function table(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid deno.lock object");
  return value as Record<string, unknown>;
}

export function parseDenoLock(text: string, limit: number) {
  const lock = table(JSON.parse(text.replace(/^\uFEFF/, "")));
  if (lock.version !== "4" && lock.version !== "5") throw new Error("Expected deno.lock v4 or v5");
  const unsupportedSources = ["jsr", "remote", "redirects"].some(key => Object.keys(table(lock[key])).length > 0) ||
    Object.keys(table(lock.specifiers)).some(specifier => !specifier.startsWith("npm:"));
  const packages = new Map<string, NpmLockedPackage>();
  const entries = Object.entries(table(lock.npm));
  if (entries.length > limit) throw new Error("deno.lock exceeds the package limit");
  for (const [key, entry] of entries) {
    const match = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)@([^_]+)(?:_.+)?$/i.exec(key);
    if (!match || semver.valid(match[2]) !== match[2]) throw new Error("deno.lock contains a record without an exact npm version");
    if (entry === undefined) throw new Error("Missing npm record in deno.lock");
    table(entry);
    const [, name, version] = match;
    const coordinate = `${name}@${version}`;
    if (!packages.has(coordinate)) packages.set(coordinate, { name, version, path: `npm/${key}` });
  }
  return { packages: [...packages.values()], unsupportedSources };
}
