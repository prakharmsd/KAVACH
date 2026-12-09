import type { NpmLockedPackage } from "./npm-lock.ts";

const MAX_REQUIREMENTS = 8 * 1024 * 1024;
const MAX_PACKAGES = 20_000;
const PEP_503_NAME = "[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*";
export const pythonPackageName = new RegExp(`^${PEP_503_NAME}$`);
export const pythonPackageVersion = /^(?:\d+!)?\d+(?:\.\d+)*(?:(?:[-_.]?(?:a|b|c|rc|alpha|beta|pre|preview)[-_.]?\d+))?(?:(?:[-_.]?(?:post|rev|r)[-_.]?\d+))?(?:[-_.]?dev[-_.]?\d+)?(?:\+[a-z0-9]+(?:[-_.][a-z0-9]+)*)?$/i;

export class RequirementsInputError extends Error {
  constructor(message: string) { super(message); this.name = "RequirementsInputError"; }
}

export function normalizePythonName(value: string): string { return value.toLowerCase().replace(/[-_.]+/g, "-"); }

/** Parses the intentionally narrow, exact-pin subset of pip requirements files. */
export function parsePythonRequirements(text: string): NpmLockedPackage[] {
  if (Buffer.byteLength(text, "utf8") > MAX_REQUIREMENTS) throw new RequirementsInputError("requirements.txt exceeds the 8 MiB limit");
  const packages: NpmLockedPackage[] = [];
  const seen = new Set<string>();
  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const lineNumber = index + 1;
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const withoutHashes = line.replace(/\s+--hash=sha256:[a-fA-F0-9]+/g, "").trim();
    const match = new RegExp(`^(${PEP_503_NAME}(?:\\[(?:${PEP_503_NAME})(?:,(?:${PEP_503_NAME}))*\\])?)==(.+)$`).exec(withoutHashes);
    const baseName = match?.[1]?.replace(/\[[^\]]*\]$/, "");
    const version = match?.[2];
    if (!baseName || !version || !pythonPackageVersion.test(version)) {
      throw new RequirementsInputError(`requirements.txt line ${lineNumber} is not an exactly pinned package (use name==version; ranges, markers, URLs, and directives are unsupported)`);
    }
    const name = normalizePythonName(baseName);
    const key = `${name}\u0000${version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    packages.push({ ecosystem: "PyPI", name, version, path: `requirements.txt:${lineNumber}` });
    if (packages.length > MAX_PACKAGES) throw new RequirementsInputError(`requirements.txt exceeds the ${MAX_PACKAGES} package limit`);
  }
  if (packages.length === 0) throw new RequirementsInputError("requirements.txt contains no exactly pinned packages");
  return packages;
}
