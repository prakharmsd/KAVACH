import { parse } from "@yarnpkg/lockfile";
import semver from "semver";
import type { NpmLockedPackage } from "./npm-lock.ts";

function publicTarball(resolved: unknown, name: string, version: string) {
  if (typeof resolved !== "string" || !URL.canParse(resolved)) return false;
  const url = new URL(resolved);
  const tarball = name.slice(name.lastIndexOf("/") + 1);
  return url.protocol === "https:" && ["registry.yarnpkg.com", "registry.npmjs.org"].includes(url.hostname) &&
    !url.port && !url.username && !url.password && !url.search &&
    url.pathname === `/${name}/-/${tarball}-${version}.tgz`;
}

export function parseYarnClassicLock(text: string, limit: number) {
  const source = text.replace(/^\uFEFF/, "");
  if (!/^# yarn lockfile v1\r?$/m.test(source) || /^__metadata:/m.test(source)) throw new Error("Expected a Yarn Classic v1 lockfile");
  const parsed = parse(source);
  if (parsed.type !== "success") throw new Error("Resolve the conflicts in yarn.lock before scanning");
  const entries = Object.entries(parsed.object);
  if (entries.length > limit) throw new Error("yarn.lock exceeds the package limit");
  const packages = new Map<string, NpmLockedPackage>();
  let unsupportedSources = false;
  for (const [descriptor, value] of entries) {
    const match = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)@(.+)$/i.exec(descriptor);
    const entry = value && typeof value === "object" ? value as { version?: unknown; resolved?: unknown } : {};
    const version = entry.version;
    if (!match || typeof version !== "string" || semver.valid(version) !== version ||
      (!semver.satisfies(version, match[2]) && !/^[a-z][a-z0-9._-]*$/i.test(match[2])) || !publicTarball(entry.resolved, match[1], version)) {
      unsupportedSources = true;
      continue;
    }
    const name = match[1];
    const coordinate = `${name}@${version}`;
    if (!packages.has(coordinate)) packages.set(coordinate, { name, version, path: `yarn/${coordinate}` });
  }
  return { packages: [...packages.values()], unsupportedSources };
}
