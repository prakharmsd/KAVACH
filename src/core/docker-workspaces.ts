import { realpath } from "node:fs/promises";
import path from "node:path";
import semver from "semver";
import { readProjectFile } from "./project-check.ts";

export function workspacePath(value: string) {
  return value.length <= 200 && value.split("/").every(part => /^[a-z\d_-][a-z\d_.-]*$/i.test(part) && part.toLowerCase() !== "node_modules");
}

export function checkWorkspaceManifest(text: string) {
  const manifest = JSON.parse(text);
  if (manifest.overrides) throw new Error("Local workspace trials do not support npm overrides");
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    for (const version of Object.values(manifest[field] ?? {})) {
      if (typeof version !== "string" || !semver.validRange(version)) throw new Error("Workspace manifests require public npm version ranges");
    }
  }
}

export async function workspaceManifests(root: string, lock: { packages: Record<string, { link?: boolean; resolved?: string }> }) {
  const resolvedRoot = await realpath(root);
  const manifests: Record<string, string> = {};
  for (const [location, entry] of Object.entries(lock.packages)) {
    if (!entry.link) continue;
    const workspace = entry.resolved;
    if (!location.startsWith("node_modules/") || !workspace || !workspacePath(workspace) || !Object.hasOwn(lock.packages, workspace)) {
      throw new Error("Unsupported link in the workspace lockfile");
    }
    const directory = path.resolve(resolvedRoot, workspace);
    if (await realpath(directory) !== directory) throw new Error("Workspace directories must not be symlinks");
    if (Object.keys(manifests).length >= 100) throw new Error("Workspace manifest limit exceeded");
    const manifest = await readProjectFile(path.join(directory, "package.json"), 128 * 1024);
    checkWorkspaceManifest(manifest);
    manifests[workspace + "/package.json"] = manifest;
  }
  return manifests;
}
