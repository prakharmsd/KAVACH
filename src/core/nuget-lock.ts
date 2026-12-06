import type { NpmLockedPackage } from "./npm-lock.ts";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid NuGet lockfile object");
  return value as Record<string, unknown>;
}
export function parseNuget(text: string, limit: number): NpmLockedPackage[] {
  const lock = object(JSON.parse(text));
  if (![1, 2].includes(Number(lock.version))) throw new Error("Expected NuGet lockfile v1 or v2");
  const packages = new Map<string, NpmLockedPackage>();
  for (const [framework, entries] of Object.entries(object(lock.dependencies))) {
    for (const [name, entry] of Object.entries(object(entries))) {
      const { type, resolved } = object(entry);
      if (!["Direct", "Transitive", "CentralTransitive"].includes(String(type))
        || !/^[a-z0-9_.-]{1,100}$/i.test(name) || typeof resolved !== "string"
        || !/^\d+(?:\.\d+){0,3}(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?$/.test(resolved)) throw new Error("Unsupported NuGet package record for " + name);
      const key = name.toLowerCase() + "@" + resolved;
      if (!packages.has(key)) packages.set(key, { name, version: resolved, ecosystem: "NuGet", path: framework + "/" + name });
      if (packages.size > limit) throw new Error("NuGet package limit exceeded");
    }
  }
  if (!packages.size) throw new Error("No locked NuGet versions");
  return [...packages.values()];
}
