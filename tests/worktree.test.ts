import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTrialWorktree, removeTrialWorktree } from "../src/core/worktree";

const temporaryDirectories: string[] = [];

async function createCommittedRepo(): Promise<{ root: string; repo: string; trials: string }> {
  const root = await mkdtemp(path.join(os.tmpdir(), "kavach-worktree-test-"));
  temporaryDirectories.push(root);
  const repo = path.join(root, "repo");
  const trials = path.join(root, "trials");
  await mkdir(repo);
  await writeFile(path.join(repo, "README.md"), "baseline\n", "utf8");
  execFileSync("git", ["init", "--quiet"], { cwd: repo, windowsHide: true });
  execFileSync("git", ["add", "README.md"], { cwd: repo, windowsHide: true });
  execFileSync(
    "git",
    ["-c", "user.name=Kavach Test", "-c", "user.email=kavach-test@example.invalid", "commit", "--quiet", "-m", "baseline"],
    { cwd: repo, windowsHide: true },
  );
  return { root, repo, trials };
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true }),
  ));
});

describe("isolated trial worktrees", () => {
  it("creates a separate branch and removes only the worktree it created", async () => {
    const { repo, trials } = await createCommittedRepo();
    const trial = await createTrialWorktree(repo, { baseDirectory: trials });

    await writeFile(path.join(trial.worktreePath, "README.md"), "trial change\n", "utf8");

    expect(await readFile(path.join(repo, "README.md"), "utf8")).toBe("baseline\n");
    expect(trial.branch).toMatch(/^codex\/kavach-trial-/);
    await removeTrialWorktree(trial);
    expect(await readFile(path.join(repo, "README.md"), "utf8")).toBe("baseline\n");
    expect(execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: repo, encoding: "utf8" })).not.toContain(trial.worktreePath);
  });

  it("refuses to create a trial from a dirty source checkout", async () => {
    const { repo, trials } = await createCommittedRepo();
    await writeFile(path.join(repo, "untracked.txt"), "keep me\n", "utf8");

    await expect(createTrialWorktree(repo, { baseDirectory: trials })).rejects.toThrow(/clean working tree/);
    expect(await readFile(path.join(repo, "untracked.txt"), "utf8")).toBe("keep me\n");
  });

  it("rejects cleanup paths outside the Kavach-owned trial directory", async () => {
    const { repo, root, trials } = await createCommittedRepo();
    const trial = await createTrialWorktree(repo, { baseDirectory: trials });

    await expect(removeTrialWorktree({ ...trial, worktreePath: root })).rejects.toThrow(/owned trial directory/);
    await removeTrialWorktree(trial);
  });

  it("refuses to delete a different Kavach-prefixed branch", async () => {
    const { repo, trials } = await createCommittedRepo();
    const trial = await createTrialWorktree(repo, { baseDirectory: trials });

    await expect(removeTrialWorktree({
      ...trial,
      branch: "codex/kavach-trial-some-other-id",
    })).rejects.toThrow(/branch not created by Kavach/);
    await removeTrialWorktree(trial);
  });
});
