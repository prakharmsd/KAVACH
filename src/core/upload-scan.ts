import { parseComposer } from "./composer-lock.ts";
import { parseNuget } from "./nuget-lock.ts";
import { buildIncompleteReport } from "./report.ts";
import { parseLegacyNpmLock, parseNpmLock } from "./npm-lock.ts";
import { scanWithAdvisoryFallback, type AdvisoryScanOptions } from "./advisory-scan.ts";
import type { AuditReport } from "./types.ts";
import { parsePythonRequirements } from "./python-requirements.ts";
import { scanPythonRequirementsText } from "./python-scan.ts";
import { parseCargoLock, CargoLockInputError } from "./cargo-lock.ts";
import { scanCargoLockText } from "./cargo-scan.ts";
import { scanGoSumText } from "./go-scan.ts";
import { parsePipfileLock } from "./pipfile-lock.ts";
import { parseGemfileLock } from "./gemfile-lock.ts";
import { npmFindingGuidance } from "./upgrade-suggestions.ts";
import { parseDenoLock } from "./deno-lock.ts";
import { parsePnpmLock } from "./pnpm-lock.ts";
import { parsePylock } from "./pylock.ts";
import { parsePythonIndexLock } from "./python-index-lock.ts";
import { parseBunLock, parseYarnBerryLock } from "./modern-js-locks.ts";
import { parseBunLockb } from "./bun-lockb.ts";
import { parseYarnClassicLock } from "./yarn-classic-lock.ts";
import { parseGradleLock } from "./gradle-lock.ts";
import { isPylockFileName, pythonRequirementsNames } from "./folder-scan.ts";

export async function scanBunBinaryLock(file: Uint8Array, targetName: string, options: UploadedLockScanOptions = {}) {
  if (file.byteLength > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError("bun.lockb exceeds the maximum size");
  try {
    const { packages, unsupportedSources } = parseBunLockb(file, options.maxPackages ?? MAX_LOCKED_PACKAGES);
    if (!packages.length) return buildIncompleteReport(targetName, 0, "No supported npm coordinates were present.", undefined, "bun.lockb", undefined, "npm");
    const report = await scanWithAdvisoryFallback(packages, targetName, options);
    if (report.dataSource) report.dataSource += " · bun.lockb npm coordinates";
    if (unsupportedSources) {
      report.status = "incomplete";
      report.providerErrors = [...(report.providerErrors ?? []), "Some bun.lockb entries were outside the supported public npm registry scan."];
    }
    return report;
  } catch (error) {
    if (/package limit/.test(readableError(error))) throw new LockfileInputError(readableError(error));
    return buildIncompleteReport(targetName, 0, readableError(error), undefined, "bun.lockb", undefined, "npm");
  }
}

export const MAX_LOCKFILE_BYTES = 8 * 1024 * 1024;
export const MAX_LOCKED_PACKAGES = 20_000;

export interface UploadedLockScanOptions extends AdvisoryScanOptions {
  maxBytes?: number;
  maxPackages?: number;
}

export class LockfileInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LockfileInputError";
  }
}

function readableError(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown scan error";
}

/** Scan lockfile JSON supplied by a user; never reads the rest of that project or runs its code. */
export async function scanNpmLockText(
  lockText: string,
  targetName: string,
  options: UploadedLockScanOptions = {},
): Promise<AuditReport> {
  const maxBytes = options.maxBytes ?? MAX_LOCKFILE_BYTES;
  const maxPackages = options.maxPackages ?? MAX_LOCKED_PACKAGES;
  if (Buffer.byteLength(lockText, "utf8") > maxBytes) {
    throw new LockfileInputError(`package-lock.json exceeds the maximum size of ${maxBytes} bytes`);
  }

  let packages: ReturnType<typeof parseNpmLock>;
  let lock: unknown;
  try {
    lock = JSON.parse(lockText);
    if (lock && typeof lock === "object" && "lockfileVersion" in lock && lock.lockfileVersion === 1 && "dependencies" in lock) {
      try {
        packages = parseLegacyNpmLock(lock, maxPackages);
      } catch (error) {
        if (/package limit/.test(readableError(error))) throw new LockfileInputError(readableError(error));
        return buildIncompleteReport(targetName, 0, readableError(error), undefined, "npm lockfile v1", undefined, "npm");
      }
      return scanWithAdvisoryFallback(packages, targetName, options);
    }
    packages = parseNpmLock(lock);
  } catch (error) {
    const message = error instanceof SyntaxError
      ? "package-lock.json is not valid JSON"
      : readableError(error);
    throw new LockfileInputError(message);
  }
  if (packages.length > maxPackages) {
    throw new LockfileInputError(`package-lock.json exceeds the package limit of ${maxPackages}`);
  }

  const report = await scanWithAdvisoryFallback(packages, targetName, options);
  report.npmGuidance = npmFindingGuidance(lock, report.findings);
  return report;
}

export async function scanRequirementsText(
  requirementsText: string,
  targetName: string,
  options: UploadedLockScanOptions = {},
): Promise<AuditReport> {
  const maxBytes = options.maxBytes ?? MAX_LOCKFILE_BYTES;
  const maxPackages = options.maxPackages ?? MAX_LOCKED_PACKAGES;
  if (Buffer.byteLength(requirementsText, "utf8") > maxBytes) {
    throw new LockfileInputError(`requirements.txt exceeds the maximum size of ${maxBytes} bytes`);
  }
  try {
    if (parsePythonRequirements(requirementsText).length > maxPackages) {
      throw new LockfileInputError(`requirements.txt exceeds the package limit of ${maxPackages}`);
    }
  } catch (error) {
    if (error instanceof LockfileInputError) throw error;
    return scanPythonRequirementsText(requirementsText, targetName, options);
  }
  return scanPythonRequirementsText(requirementsText, targetName, options);
}

export async function scanDependencyFileText(
  fileName: string,
  text: string,
  targetName: string,
  options: UploadedLockScanOptions = {},
): Promise<AuditReport> {
  if (fileName === "gradle.lockfile" || fileName === "buildscript-gradle.lockfile") {
    if (Buffer.byteLength(text) > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError(`${fileName} exceeds the maximum size`);
    let lock: ReturnType<typeof parseGradleLock>;
    try {
      lock = parseGradleLock(text, options.maxPackages ?? MAX_LOCKED_PACKAGES);
    } catch (error) {
      throw new LockfileInputError(readableError(error));
    }
    if (!lock.packages.length) return buildIncompleteReport(targetName, 0, "No supported Maven coordinates were present.", undefined, fileName, undefined, "Maven");
    const report = await scanWithAdvisoryFallback(lock.packages, targetName, options);
    if (report.dataSource) report.dataSource += " · locked Gradle coordinates treated as Maven Central artifacts";
    if (lock.skipped) {
      report.status = "incomplete";
      report.providerErrors = [...(report.providerErrors ?? []), `Skipped ${lock.skipped} changing or unsupported Gradle lockfile entries.`];
    }
    return report;
  }
  if (fileName === "deno.lock" || fileName === "yarn.lock" || fileName === "pnpm-lock.yaml" || fileName === "bun.lock") {
    if (Buffer.byteLength(text) > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError(`${fileName} exceeds the maximum size`);
    try {
      const parsers = {
        "deno.lock": parseDenoLock,
        "pnpm-lock.yaml": parsePnpmLock,
        "bun.lock": parseBunLock,
        "yarn.lock": /^__metadata:\s*$/m.test(text) ? parseYarnBerryLock : parseYarnClassicLock,
      };
      const parse = parsers[fileName];
      const { packages, unsupportedSources } = parse(text, options.maxPackages ?? MAX_LOCKED_PACKAGES);
      if (!packages.length) return buildIncompleteReport(targetName, 0, "No supported npm coordinates were present.", undefined, fileName, undefined, "npm");
      const report = await scanWithAdvisoryFallback(packages, targetName, options);
      if (report.dataSource) report.dataSource += ` · ${fileName} npm coordinates`;
      if (unsupportedSources) {
        report.status = "incomplete";
        const note = fileName === "deno.lock" ? "JSR and remote imports were outside this npm advisory scan."
          : `Some ${fileName} entries were outside the supported npm coordinate scan.`;
        report.providerErrors = [...(report.providerErrors ?? []), note];
      }
      return report;
    } catch (error) {
      if (/package limit/.test(readableError(error))) throw new LockfileInputError(readableError(error));
      return buildIncompleteReport(targetName, 0, readableError(error), undefined, fileName, undefined, "npm");
    }
  }
  if (fileName === "Gemfile.lock" || fileName === "gems.locked") {
    if (Buffer.byteLength(text) > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError(`${fileName} exceeds the maximum size`);
    try {
      const packages = parseGemfileLock(text, options.maxPackages ?? MAX_LOCKED_PACKAGES);
      return await scanWithAdvisoryFallback(packages, targetName, options);
    } catch (error) {
      return buildIncompleteReport(targetName, 0, readableError(error), undefined, fileName, undefined, "RubyGems");
    }
  }
  const pythonLockFormat = isPylockFileName(fileName) ? "pylock.toml" : fileName;
  if (pythonLockFormat === "pylock.toml" || pythonLockFormat === "poetry.lock" || pythonLockFormat === "uv.lock") {
    if (Buffer.byteLength(text) > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError(`${fileName} exceeds the maximum size`);
    try {
      const limit = options.maxPackages ?? MAX_LOCKED_PACKAGES;
      const { packages, skipped } = pythonLockFormat === "pylock.toml" ? parsePylock(text, limit) : parsePythonIndexLock(pythonLockFormat, text, limit);
      if (!packages.length) return buildIncompleteReport(targetName, 0, "No supported public PyPI pins were present.", undefined, fileName, undefined, "PyPI");
      const report = await scanWithAdvisoryFallback(packages, targetName, options);
      if (report.dataSource) report.dataSource += ` · ${fileName} pins across environments; markers are not evaluated`;
      if (skipped) {
        report.status = "incomplete";
        report.providerErrors = [...(report.providerErrors ?? []), `Skipped ${skipped} unsupported ${fileName} entries.`];
      }
      return report;
    } catch (error) {
      if (/package limit/.test(readableError(error))) throw new LockfileInputError(readableError(error));
      return buildIncompleteReport(targetName, 0, readableError(error), undefined, fileName, undefined, "PyPI");
    }
  }
  if (fileName === "Pipfile.lock") {
    if (Buffer.byteLength(text) > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError("Pipfile.lock exceeds the maximum size");
    try {
      const packages = parsePipfileLock(text, options.maxPackages ?? MAX_LOCKED_PACKAGES);
      const report = await scanWithAdvisoryFallback(packages, targetName, options);
      if (report.dataSource) report.dataSource += " · Pipfile.lock pins across all groups; markers are not evaluated";
      return report;
    } catch (error) {
      return buildIncompleteReport(targetName, 0, error instanceof SyntaxError ? "Pipfile.lock is not valid JSON" : readableError(error), undefined, fileName, undefined, "PyPI");
    }
  }
  if (fileName === "packages.lock.json" || fileName === "composer.lock") {
    const composer = fileName === "composer.lock";
    if (Buffer.byteLength(text) > (options.maxBytes ?? MAX_LOCKFILE_BYTES)) throw new LockfileInputError("Dependency file exceeds maximum size");
    try {
      const packages = (composer ? parseComposer : parseNuget)(text, options.maxPackages ?? MAX_LOCKED_PACKAGES);
      return await scanWithAdvisoryFallback(packages, targetName, options);
    } catch (error) {
      return buildIncompleteReport(targetName, 0, readableError(error), undefined, fileName, undefined, composer ? "Packagist" : "NuGet");
    }
  }
  if (fileName === "package-lock.json" || fileName === "npm-shrinkwrap.json") return scanNpmLockText(text, targetName, options);
  if (pythonRequirementsNames.has(fileName)) return scanRequirementsText(text, targetName, options);
  if (fileName === "Cargo.lock") {
    const maxBytes = options.maxBytes ?? MAX_LOCKFILE_BYTES;
    const maxPackages = options.maxPackages ?? MAX_LOCKED_PACKAGES;
    try {
      if (Buffer.byteLength(text, "utf8") > maxBytes) throw new LockfileInputError(`Cargo.lock exceeds the maximum size of ${maxBytes} bytes`);
      const packages = parseCargoLock(text, { maxBytes, maxPackages });
      return scanWithAdvisoryFallback(packages, targetName, options);
    } catch (error) {
      if (error instanceof LockfileInputError) throw error;
      if (error instanceof CargoLockInputError && /maximum size|package limit/.test(error.message)) throw new LockfileInputError(error.message);
      return scanCargoLockText(text, targetName, options);
    }
  }
  if (fileName === "go.sum") {
    const maxBytes = options.maxBytes ?? MAX_LOCKFILE_BYTES;
    const maxPackages = options.maxPackages ?? MAX_LOCKED_PACKAGES;
    if (Buffer.byteLength(text, "utf8") > maxBytes) throw new LockfileInputError(`go.sum exceeds the maximum size of ${maxBytes} bytes`);
    return scanGoSumText(text, targetName, { ...options, maxBytes, maxPackages });
  }
  throw new LockfileInputError("Choose a supported npm, NuGet, Composer, PyPI, Cargo, Go, or Ruby dependency file");
}
