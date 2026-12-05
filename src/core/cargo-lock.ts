import type { NpmLockedPackage } from "./npm-lock.ts";

export const MAX_CARGO_LOCK_BYTES = 8 * 1024 * 1024;
export const MAX_CARGO_PACKAGES = 20_000;

export class CargoLockInputError extends Error {
  constructor(message: string) { super(message); this.name = "CargoLockInputError"; }
}

interface CargoLockLimits { maxBytes?: number; maxPackages?: number }

function readTomlString(line: string, key: string): string | undefined {
  const match = new RegExp(`^${key}\\s*=\\s*("(?:\\\\.|[^"\\\\])*")\\s*(?:#.*)?$`).exec(line.trim());
  if (!match) return undefined;
  try {
    const value: unknown = JSON.parse(match[1]);
    return typeof value === "string" ? value : undefined;
  } catch { return undefined; }
}

/** Parses bounded Cargo.lock v3/v4 records for crates.io only; never resolves Cargo or runs Rust code. */
export function parseCargoLock(text: string, limits: CargoLockLimits = {}): NpmLockedPackage[] {
  const maxBytes = limits.maxBytes ?? MAX_CARGO_LOCK_BYTES;
  const maxPackages = limits.maxPackages ?? MAX_CARGO_PACKAGES;
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new CargoLockInputError(`Cargo.lock exceeds the maximum size of ${maxBytes} bytes`);

  const header = /^\s*version\s*=\s*(\d+)\s*(?:#.*)?$/m.exec(text);
  const lockVersion = Number(header?.[1]);
  if (lockVersion !== 3 && lockVersion !== 4) {
    throw new CargoLockInputError("Unsupported Cargo.lock: lockfile version 3 or 4 is required");
  }
  const blocks = text.split(/^\s*\[\[package\]\]\s*$/m).slice(1);
  if (blocks.length === 0) throw new CargoLockInputError("Cargo.lock has no [[package]] records");

  const packages: NpmLockedPackage[] = [];
  const seen = new Set<string>();
  for (const [index, block] of blocks.entries()) {
    const lines = block.split(/\r?\n/).filter((line) => !line.trim().startsWith("#"));
    const nameLine = lines.find((line) => /^\s*name\s*=/.test(line));
    const versionLine = lines.find((line) => /^\s*version\s*=/.test(line));
    const sourceLine = lines.find((line) => /^\s*source\s*=/.test(line));
    const name = nameLine ? readTomlString(nameLine, "name") : undefined;
    const version = versionLine ? readTomlString(versionLine, "version") : undefined;
    const source = sourceLine ? readTomlString(sourceLine, "source") : undefined;
    if (!name || !version || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name) || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
      throw new CargoLockInputError(`Cargo.lock package record ${index + 1} is malformed or has an unsupported version`);
    }
    if (sourceLine && !source) throw new CargoLockInputError(`Cargo.lock package record ${index + 1} has a malformed source`);
    if (!source) continue; // Workspace/path package records do not identify a crates.io advisory coordinate.
    if (source !== "registry+https://github.com/rust-lang/crates.io-index" && source !== "sparse+https://index.crates.io/") {
      throw new CargoLockInputError(`Cargo.lock package ${name} uses an unsupported Cargo source; only crates.io registry packages are scanned`);
    }
    const key = `${name.toLowerCase().replace(/-/g, "_")}\u0000${version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    packages.push({ ecosystem: "crates.io", name, version, path: `Cargo.lock:[[package]]:${index + 1}` });
    if (packages.length > maxPackages) throw new CargoLockInputError(`Cargo.lock exceeds the package limit of ${maxPackages}`);
  }
  if (packages.length === 0) throw new CargoLockInputError("Cargo.lock contains no supported crates.io package records");
  return packages;
}
