import { parseNpmLock } from "./npm-lock.ts";
import { scanOsvPackages, type OsvClientOptions } from "./osv.ts";
import { buildAuditReport, buildIncompleteReport } from "./report.ts";
import type { AuditReport } from "./types.ts";

export const MAX_LOCKFILE_BYTES = 8 * 1024 * 1024;
export const MAX_LOCKED_PACKAGES = 20_000;

export interface UploadedLockScanOptions extends OsvClientOptions {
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
  try {
    packages = parseNpmLock(JSON.parse(lockText) as unknown);
  } catch (error) {
    const message = error instanceof SyntaxError
      ? "package-lock.json is not valid JSON"
      : readableError(error);
    throw new LockfileInputError(message);
  }
  if (packages.length > maxPackages) {
    throw new LockfileInputError(`package-lock.json exceeds the package limit of ${maxPackages}`);
  }

  try {
    const results = await scanOsvPackages(packages, options);
    return buildAuditReport(targetName, results);
  } catch (error) {
    return buildIncompleteReport(targetName, packages.length, readableError(error));
  }
}
