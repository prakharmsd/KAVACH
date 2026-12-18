import { parse } from "smol-toml";
import type { NpmLockedPackage } from "./npm-lock.ts";
import { normalizePythonName, pythonPackageName, pythonPackageVersion } from "./python-requirements.ts";

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function publicArtifact(value: unknown): boolean {
  if (!record(value) || value.path !== undefined || typeof value.url !== "string") return false;
  try {
    const url = new URL(value.url);
    return url.origin === "https://files.pythonhosted.org" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function parsePylock(text: string, limit: number) {
  let lock;
  try {
    lock = parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("pylock.toml is not valid TOML");
  }
  if (lock["lock-version"] !== "1.0" || !Array.isArray(lock.packages)) {
    throw new Error("Expected pylock.toml format 1.0 with a packages list");
  }
  if (lock.packages.length > limit) throw new Error("pylock.toml exceeds the package limit");

  const packages = new Map<string, NpmLockedPackage>();
  let skipped = 0;
  for (const item of lock.packages as unknown[]) {
    if (!record(item) || typeof item.name !== "string" || !pythonPackageName.test(item.name) ||
      typeof item.version !== "string" || !pythonPackageVersion.test(item.version) ||
      ["vcs", "directory", "archive"].some(key => key in item) ||
      (item.index !== undefined && item.index !== "https://pypi.org/simple/" && item.index !== "https://pypi.org/simple")) {
      skipped++;
      continue;
    }
    const wheels = item.wheels ?? [];
    const artifacts = Array.isArray(wheels) ? [...wheels, ...(item.sdist === undefined ? [] : [item.sdist])] : [];
    if (!artifacts.length || !artifacts.every(publicArtifact)) {
      skipped++;
      continue;
    }
    const name = normalizePythonName(item.name);
    const version = item.version;
    packages.set(`${name}@${version}`, { ecosystem: "PyPI", name, version, path: `packages/${name}@${version}` });
  }
  return { packages: [...packages.values()], skipped };
}
