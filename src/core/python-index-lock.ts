import { parse } from "smol-toml";
import type { NpmLockedPackage } from "./npm-lock.ts";
import { normalizePythonName, pythonPackageName, pythonPackageVersion } from "./python-requirements.ts";

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function publicIndex(value: unknown) {
  return value === "https://pypi.org/simple" || value === "https://pypi.org/simple/";
}

export function parsePythonIndexLock(
  fileName: "poetry.lock" | "uv.lock", text: string, limit: number,
) {
  let lock: Record<string, unknown>;
  try {
    lock = parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(`${fileName} is not valid TOML`);
  }
  const poetry = fileName === "poetry.lock";
  const supportedVersion = poetry
    ? record(lock.metadata) && ["2.0", "2.1"].includes(String(lock.metadata["lock-version"]))
    : lock.version === 1;
  if (!supportedVersion || !Array.isArray(lock.package)) throw new Error(`Unsupported ${fileName} version or package table`);
  if (lock.package.length > limit) throw new Error(`${fileName} exceeds the package limit`);

  const packages = new Map<string, NpmLockedPackage>();
  let skipped = 0;
  for (const item of lock.package as unknown[]) {
    if (!record(item) || typeof item.name !== "string" || !pythonPackageName.test(item.name) ||
      typeof item.version !== "string" || !pythonPackageVersion.test(item.version)) {
      skipped++;
      continue;
    }
    const source = item.source;
    // uv includes the root project itself in the package array.
    if (!poetry && record(source) && Object.keys(source).length === 1 &&
      (source.virtual === "." || source.editable === ".")) continue;
    const supportedSource = poetry ? source === undefined || (record(source) && source.type === "legacy" && publicIndex(source.url))
      : record(source) && Object.keys(source).length === 1 && publicIndex(source.registry);
    if (!supportedSource) {
      skipped++;
      continue;
    }
    const name = normalizePythonName(item.name);
    const version = item.version;
    packages.set(`${name}@${version}`, { ecosystem: "PyPI", name, version, path: `package/${name}@${version}` });
  }
  return { packages: [...packages.values()], skipped };
}
