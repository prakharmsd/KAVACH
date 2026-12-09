import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

export const projectCheckScripts = ["test", "build", "typecheck", "lint"] as const;
export type CheckScript = (typeof projectCheckScripts)[number];

export const projectCheckFlags = {
  test: "--run-project-tests",
  build: "--run-project-build",
  typecheck: "--run-project-typecheck",
  lint: "--run-project-lint",
} satisfies Record<CheckScript, string>;

export async function readProjectFile(file: string, limit: number) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size > limit) throw new Error("Unsupported file: " + file);
  return readFile(file, "utf8");
}

export async function matchingLockfile(root: string, expectedDigest?: string) {
  const locked = await readProjectFile(path.join(root, "package-lock.json"), 8 * 1024 * 1024);
  if (expectedDigest !== undefined && createHash("sha256").update(locked.replace(/^\uFEFF/, "")).digest("hex") !== expectedDigest) {
    throw new Error("This folder's package-lock.json differs from the saved scan. Scan this folder again or choose its matching project folder.");
  }
  return locked;
}

export function availableProjectChecks(manifest: { scripts?: Record<string, unknown> }): CheckScript[] {
  return projectCheckScripts.filter(check => {
    const command = manifest.scripts?.[check];
    return typeof command === "string" && command.trim().length > 0;
  });
}
