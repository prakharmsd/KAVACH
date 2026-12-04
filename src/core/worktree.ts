import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const GIT_TIMEOUT_MS = 15_000;
const BRANCH_PREFIX = "codex/kavach-trial-";

export interface TrialWorktree {
  id: string;
  token: string;
  repoRoot: string;
  worktreeRoot: string;
  worktreePath: string;
  ownershipMarker: string;
  branch: string;
  baseCommit: string;
}

export interface CreateTrialWorktreeOptions {
  /** Override only for tests; production uses the Kavach-owned OS temp directory. */
  baseDirectory?: string;
}

function runGit(repoRoot: string, args: string[]): string {
  try {
    return execFileSync("git", args, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: GIT_TIMEOUT_MS,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    const details = error instanceof Error ? error.message : "unknown git error";
    throw new Error(`git ${args[0]} failed: ${details}`);
  }
}

function isDirectChild(parentPath: string, childPath: string): boolean {
  return path.dirname(path.resolve(childPath)) === path.resolve(parentPath);
}

function samePath(left: string, right: string): boolean {
  const a = path.resolve(left);
  const b = path.resolve(right);
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function worktreePathsFromList(output: string): string[] {
  return output
    .split(/\r?\n/)
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length));
}

export async function createTrialWorktree(
  repositoryPath: string,
  options: CreateTrialWorktreeOptions = {},
): Promise<TrialWorktree> {
  const requestedPath = await realpath(path.resolve(repositoryPath));
  const repoRootText = runGit(requestedPath, ["rev-parse", "--show-toplevel"]);
  const repoRoot = await realpath(repoRootText);
  const status = runGit(repoRoot, ["status", "--porcelain=v1", "--untracked-files=all"]);
  if (status.length > 0) {
    throw new Error("A clean working tree is required before creating an upgrade trial");
  }

  const baseCommit = runGit(repoRoot, ["rev-parse", "--verify", "HEAD"]);
  if (!baseCommit) throw new Error("A committed baseline is required before creating an upgrade trial");

  const id = randomUUID();
  const token = randomUUID();
  const worktreeRoot = await mkdirAndResolve(
    options.baseDirectory ?? path.join(os.tmpdir(), "kavach-pr-trials"),
  );
  const worktreePath = path.join(worktreeRoot, `trial-${id}`);
  const ownershipMarker = path.join(worktreeRoot, `.${id}.owner`);
  const branch = `${BRANCH_PREFIX}${id}`;

  await writeFile(ownershipMarker, token, { encoding: "utf8", flag: "wx" });
  try {
    runGit(repoRoot, ["worktree", "add", "--quiet", "-b", branch, worktreePath, baseCommit]);
  } catch (error) {
    await unlink(ownershipMarker).catch(() => undefined);
    throw error;
  }

  return { id, token, repoRoot, worktreeRoot, worktreePath, ownershipMarker, branch, baseCommit };
}

async function mkdirAndResolve(directory: string): Promise<string> {
  await mkdir(directory, { recursive: true });
  return realpath(directory);
}

export async function removeTrialWorktree(trial: TrialWorktree): Promise<void> {
  const worktreeRoot = path.resolve(trial.worktreeRoot);
  const worktreePath = path.resolve(trial.worktreePath);
  const markerPath = path.resolve(trial.ownershipMarker);
  if (!isDirectChild(worktreeRoot, worktreePath) || !samePath(path.basename(worktreePath), `trial-${trial.id}`)) {
    throw new Error("Refusing cleanup outside the owned trial directory");
  }
  if (!isDirectChild(worktreeRoot, markerPath) || !samePath(path.basename(markerPath), `.${trial.id}.owner`)) {
    throw new Error("Refusing cleanup without a valid Kavach ownership marker");
  }
  if (trial.branch !== `${BRANCH_PREFIX}${trial.id}`) {
    throw new Error("Refusing cleanup of a branch not created by Kavach");
  }

  const token = await readFile(markerPath, "utf8").catch(() => "");
  if (token !== trial.token) throw new Error("Refusing cleanup without a matching Kavach ownership token");

  const registeredPaths = worktreePathsFromList(runGit(trial.repoRoot, ["worktree", "list", "--porcelain"]));
  if (!registeredPaths.some((registered) => samePath(registered, worktreePath))) {
    throw new Error("Refusing cleanup because Git does not list this owned worktree");
  }

  runGit(trial.repoRoot, ["worktree", "remove", "--force", worktreePath]);
  runGit(trial.repoRoot, ["branch", "-D", "--", trial.branch]);
  await unlink(markerPath);
}
