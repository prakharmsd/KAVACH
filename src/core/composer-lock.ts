import type { NpmLockedPackage } from "./npm-lock.ts";

export function parseComposer(text: string, limit: number): NpmLockedPackage[] {
  const lock = JSON.parse(text) as Record<string, unknown>;
  const packages: NpmLockedPackage[] = [];
  for (const group of ["packages", "packages-dev"]) {
    const entries = lock[group];
    if (!Array.isArray(entries)) throw new Error("Missing Composer lock section " + group);
    for (const entry of entries) {
      if (typeof entry?.name !== "string" || !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(entry.name)
        || typeof entry.version !== "string" || !/^v?\d+\.\d+\.\d+(?:\.\d+)?$/.test(entry.version)
        || ["path","artifact"].includes(entry.dist?.type)) throw new Error("Expected a tagged Composer release");
      packages.push({ ecosystem:"Packagist", name:entry.name, version:entry.version.replace(/^v/, ""), path:group + "/" + entry.name });
      if (packages.length > limit) throw new Error("Composer package limit exceeded");
    }
  }
  if (!packages.length) throw new Error("No locked Composer releases");
  return packages;
}
