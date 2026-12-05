import semver from "semver";
import { fixedVersionsFor } from "./report.ts";
import type { NpmLockedPackage } from "./npm-lock.ts";
import type { OsvVulnerability } from "./types.ts";

export const DEFAULT_TRIAL_PACKAGE = "lodash";
export const DEFAULT_TRIAL_VERSION = "4.18.1";

export interface TrialOptions {
  packageName?: string;
  targetVersion?: string;
}

export interface FixtureTrialRequest {
  packageName: string;
  from: string;
  to: string;
}

export function resolveFixtureTrialRequest(
  dependencies: Record<string, unknown>,
  lockedPackages: NpmLockedPackage[],
  options: TrialOptions,
): FixtureTrialRequest {
  const packageName = options.packageName ?? DEFAULT_TRIAL_PACKAGE;
  if (typeof dependencies[packageName] !== "string") {
    throw new Error(`${packageName} is not a direct dependency in the controlled fixture`);
  }
  const locked = lockedPackages.find((item) => item.name === packageName && item.path === `node_modules/${packageName}`);
  if (!locked) throw new Error(`${packageName} has no root-level locked version in the controlled fixture`);

  const targetVersion = options.targetVersion ?? (packageName === DEFAULT_TRIAL_PACKAGE ? DEFAULT_TRIAL_VERSION : undefined);
  if (!targetVersion || semver.valid(targetVersion) !== targetVersion) {
    throw new Error("An exact semantic target version is required, such as 1.2.3");
  }
  const versionOrder = semver.compare(targetVersion, locked.version);
  if (versionOrder === 0) throw new Error(`${packageName}@${targetVersion} is already installed in the controlled fixture`);
  if (versionOrder < 0) throw new Error(`${packageName}@${targetVersion} must be newer than the installed ${locked.version} version`);
  return { packageName, from: locked.version, to: targetVersion };
}

export function targetCoversAdvisoryFixes(
  vulnerabilities: OsvVulnerability[],
  packageName: string,
  installedVersion: string,
  targetVersion: string,
): boolean {
  return vulnerabilities.length > 0 && vulnerabilities.every((vulnerability) => {
    const fixes = fixedVersionsFor(vulnerability, packageName, installedVersion, "npm");
    return fixes.length > 0 && fixes.some((fixed) => semver.valid(fixed) !== null && semver.compare(targetVersion, fixed) >= 0);
  });
}

export function parseTrialOptions(args: string[]): TrialOptions {
  let packageName: string | undefined;
  let targetVersion: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (option !== "--package" && option !== "--version") throw new Error(`Unsupported option: ${option}`);
    const value = args[index + 1]?.trim();
    if (!value || value.startsWith("--")) throw new Error(`${option} requires a value`);
    if (option === "--package") {
      if (packageName) throw new Error("Duplicate --package option");
      packageName = value;
    } else {
      if (targetVersion) throw new Error("Duplicate --version option");
      targetVersion = value;
    }
    index += 1;
  }
  return { packageName, targetVersion };
}
