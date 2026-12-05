import type { NpmLockedPackage } from "./npm-lock.ts";

export const MAX_GO_SUM_BYTES = 8 * 1024 * 1024;
export const MAX_GO_SUM_PACKAGES = 20_000;

export class GoSumInputError extends Error {
  constructor(message: string) { super(message); this.name = "GoSumInputError"; }
}

interface GoSumLimits { maxBytes?: number; maxPackages?: number }

const GO_VERSION = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const GO_SUM_HASH = /^h1:[A-Za-z0-9+/]{43}=$/;

function decodeModulePath(value: string, lineNumber: number): string {
  let decoded = "";
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character !== "!") { decoded += character; continue; }
    const escaped = value[index + 1];
    if (!escaped || !/[a-z]/.test(escaped)) {
      throw new GoSumInputError(`go.sum line ${lineNumber} has an invalid escaped module path`);
    }
    decoded += escaped.toUpperCase();
    index += 1;
  }
  if (decoded.length > 512 || decoded.startsWith("/") || decoded.endsWith("/")
    || decoded.split("/").some((part) => !part || part === "." || part === ".." || !/^[A-Za-z0-9._~-]+$/.test(part))) {
    throw new GoSumInputError(`go.sum line ${lineNumber} has an invalid module path`);
  }
  return decoded;
}

/** Parses Go module coordinates from go.sum without invoking the Go toolchain. */
export function parseGoSum(text: string, limits: GoSumLimits = {}): NpmLockedPackage[] {
  const maxBytes = limits.maxBytes ?? MAX_GO_SUM_BYTES;
  const maxPackages = limits.maxPackages ?? MAX_GO_SUM_PACKAGES;
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new GoSumInputError(`go.sum exceeds the maximum size of ${maxBytes} bytes`);

  const packages: NpmLockedPackage[] = [];
  const seen = new Set<string>();
  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const lineNumber = index + 1;
    const line = rawLine.trim();
    if (!line) continue;
    const fields = line.split(/\s+/);
    if (fields.length !== 3 || !GO_SUM_HASH.test(fields[2])) {
      throw new GoSumInputError(`go.sum line ${lineNumber} is malformed or uses an unsupported checksum`);
    }
    const name = decodeModulePath(fields[0], lineNumber);
    const version = fields[1].endsWith("/go.mod") ? fields[1].slice(0, -"/go.mod".length) : fields[1];
    if (!GO_VERSION.test(version)) throw new GoSumInputError(`go.sum line ${lineNumber} has an unsupported Go module version`);
    const key = `${name}\u0000${version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    packages.push({ ecosystem: "Go", name, version, path: `go.sum:${lineNumber}` });
    if (packages.length > maxPackages) throw new GoSumInputError(`go.sum exceeds the package limit of ${maxPackages}`);
  }
  if (packages.length === 0) throw new GoSumInputError("go.sum contains no supported module records");
  return packages;
}
