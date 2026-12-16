import semver from "semver";
import { workspaceDependencyLocation } from "./npm-lock.ts";

interface Manifest {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  workspaces?: unknown;
}
interface Lock {
  lockfileVersion: number;
  packages: Record<string, { name?: string; version?: string; link?: boolean; resolved?: string }>;
}
export function trialInput(manifest: Manifest, lock: Lock, name: string, to: string, workspace = "", manifestPaths: string[] = []) {
  if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name) || !semver.valid(to)) throw new Error("Expected an npm package and exact version");
  if (manifest.workspaces || ![2, 3].includes(lock.lockfileVersion)) throw new Error("Use a single-package npm lockfile v2/v3");
  const section = Object.hasOwn(manifest.dependencies ?? {}, name) ? "dependencies" : "devDependencies";
  const location = workspaceDependencyLocation(lock.packages, name, workspace);
  const from = location ? lock.packages[location]?.version : undefined;
  if (!Object.hasOwn(manifest[section] ?? {}, name) || !from || !semver.valid(from) || semver.compare(to, from) <= 0) throw new Error("Choose a newer version of a locked direct dependency");
  for (const [key, record] of Object.entries(lock.packages)) {
    if (!key) continue;
    if (workspace && (manifestPaths.includes(key + "/package.json") ||
      record.link && record.resolved && manifestPaths.includes(record.resolved + "/package.json"))) continue;
    if (!/(^|\/)node_modules\//.test(key) || record.link || (record.resolved ? !record.resolved.startsWith("https://registry.npmjs.org/") : !semver.valid(record.version ?? ""))) throw new Error("Only public npm registry dependencies are supported");
  }
  return { from, section };
}
