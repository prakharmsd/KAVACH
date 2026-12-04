import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanNpmProject } from "./scan.ts";
import { createTrialWorktree, removeTrialWorktree, type TrialWorktree } from "./worktree.ts";
import type { AuditReport } from "./types.ts";

const PACKAGE_NAME = "lodash";
const TARGET_VERSION = "4.18.1";
const COMMAND_TIMEOUT_MS = 120_000;
const OUTPUT_LIMIT = 20_000;

export interface TrialCommandResult {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface UpgradeTrialReport {
  schemaVersion: 1;
  generatedAt: string;
  status: "passed" | "failed" | "incomplete";
  package: { name: string; from: string; to: string };
  isolation: { method: "temporary Git worktree"; sourceCheckoutChanged: false };
  baselineAudit?: AuditReport;
  afterAudit?: AuditReport;
  commands: TrialCommandResult[];
  diff: string;
  prSummary: string;
  message?: string;
}

function trimOutput(value: unknown): string {
  if (typeof value === "string") return value.slice(-OUTPUT_LIMIT);
  if (Buffer.isBuffer(value)) return value.toString("utf8").slice(-OUTPUT_LIMIT);
  return "";
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    timeout: COMMAND_TIMEOUT_MS,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runNpm(cwd: string, args: string[]): TrialCommandResult {
  const command = `npm ${args.join(" ")}`;
  const startedAt = Date.now();
  try {
    const windows = process.platform === "win32";
    const result = windows
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", `npm.cmd ${args.join(" ")}`], {
          cwd,
          encoding: "utf8",
          windowsHide: true,
          timeout: COMMAND_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
        })
      : execFileSync("npm", args, {
          cwd,
          encoding: "utf8",
          windowsHide: true,
          timeout: COMMAND_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
        });
    return { command, exitCode: 0, stdout: trimOutput(result), stderr: "", durationMs: Date.now() - startedAt };
  } catch (error) {
    const details = error as { status?: number | null; stdout?: unknown; stderr?: unknown; message?: string };
    return {
      command,
      exitCode: typeof details.status === "number" ? details.status : 1,
      stdout: trimOutput(details.stdout),
      stderr: trimOutput(details.stderr ?? details.message),
      durationMs: Date.now() - startedAt,
    };
  }
}

function baseReport(from: string, commands: TrialCommandResult[]): UpgradeTrialReport {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status: "incomplete",
    package: { name: PACKAGE_NAME, from, to: TARGET_VERSION },
    isolation: { method: "temporary Git worktree", sourceCheckoutChanged: false },
    commands,
    diff: "",
    prSummary: "",
  };
}

async function captureDiff(worktreePath: string): Promise<string> {
  try {
    return runGit(worktreePath, ["diff", "--", "package.json", "package-lock.json"]);
  } catch {
    return "Diff unavailable.";
  }
}

function makeSummary(report: UpgradeTrialReport): string {
  const checks = report.commands.map((item) => `- \`${item.command}\`: ${item.exitCode === 0 ? "passed" : `failed (exit ${item.exitCode})`}`);
  const status = report.status === "passed" ? "Checks passed" : `Trial ${report.status}`;
  return [
    `## KAVACH dependency trial: ${report.package.name} ${report.package.from} → ${report.package.to}`,
    "",
    `**Result:** ${status}. This is a proposed worktree diff for human review; nothing was merged.`,
    "",
    "### Verification",
    ...(checks.length > 0 ? checks : ["- No command result recorded."]),
    `- Before upgrade: ${report.baselineAudit?.status ?? "not available"}`,
    `- After upgrade: ${report.afterAudit?.status ?? "not available"}`,
    "",
    "Passing named checks are evidence, not a guarantee of correctness or security.",
  ].join("\n");
}

/** Runs the fixed lodash demo upgrade only; the CLI does not accept arbitrary target paths or commands. */
export async function runControlledFixtureTrial(reportPath?: string): Promise<UpgradeTrialReport> {
  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = path.resolve(moduleDirectory, "../..");
  const fixturePath = path.join(projectRoot, "fixtures", "vulnerable-demo-app");
  const fixturePackage = JSON.parse(await readFile(path.join(fixturePath, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const from = fixturePackage.dependencies?.[PACKAGE_NAME];
  if (!from) throw new Error("Controlled fixture must declare lodash as a direct dependency");

  const commands: TrialCommandResult[] = [];
  const report = baseReport(from.replace(/^\^|~/, ""), commands);
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "kavach-demo-trial-"));
  let trial: TrialWorktree | undefined;
  let cleanupError: string | undefined;

  try {
    const seedPath = path.join(tempRoot, "fixture-source");
    await cp(fixturePath, seedPath, {
      recursive: true,
      filter: (source) => !["node_modules", ".git"].includes(path.basename(source)),
    });
    runGit(seedPath, ["init", "--quiet"]);
    runGit(seedPath, ["add", "-A"]);
    runGit(seedPath, ["-c", "user.name=Kavach Trial", "-c", "user.email=kavach-trial@example.invalid", "commit", "--quiet", "-m", "controlled fixture baseline"]);
    trial = await createTrialWorktree(seedPath, { baseDirectory: path.join(tempRoot, "trial-worktrees") });

    commands.push(runNpm(trial.worktreePath, ["ci", "--ignore-scripts"]));
    if (commands.at(-1)?.exitCode !== 0) throw new Error("Fixture dependency install failed before the trial");
    commands.push(runNpm(trial.worktreePath, ["test"]));
    if (commands.at(-1)?.exitCode !== 0) throw new Error("The fixture baseline tests did not pass");

    report.baselineAudit = await scanNpmProject(trial.worktreePath);
    if (report.baselineAudit.status === "incomplete") throw new Error("Baseline vulnerability scan was incomplete; no security result can be compared");
    if (!report.baselineAudit.findings.some((item) => item.package.name === PACKAGE_NAME)) {
      throw new Error("The controlled fixture no longer has a matching lodash advisory");
    }

    commands.push(runNpm(trial.worktreePath, ["install", "--ignore-scripts", "--save-exact", `${PACKAGE_NAME}@${TARGET_VERSION}`]));
    if (commands.at(-1)?.exitCode !== 0) throw new Error("The pinned lodash upgrade command failed");
    commands.push(runNpm(trial.worktreePath, ["test"]));
    if (commands.at(-1)?.exitCode !== 0) throw new Error("Fixture tests failed after the upgrade");

    report.afterAudit = await scanNpmProject(trial.worktreePath);
    if (report.afterAudit.status === "incomplete") throw new Error("Post-upgrade vulnerability scan was incomplete");
    if (report.afterAudit.findings.some((item) => item.package.name === PACKAGE_NAME)) {
      throw new Error("Advisory sources still report lodash vulnerabilities after the upgrade");
    }
    report.status = "passed";
  } catch (error) {
    report.status = error instanceof Error && /scan was incomplete|scan was incomplete|scan was incomplete/i.test(error.message)
      ? "incomplete"
      : "failed";
    report.message = error instanceof Error ? error.message : "Unexpected controlled trial failure";
  } finally {
    if (trial) report.diff = await captureDiff(trial.worktreePath);
    report.prSummary = makeSummary(report);
    report.generatedAt = new Date().toISOString();
    let persistenceError: string | undefined;
    if (reportPath) {
      try {
        await writeTrialReport(report, reportPath);
      } catch (error) {
        persistenceError = error instanceof Error ? error.message : "Could not preserve the trial report before cleanup";
      }
    }

    if (trial) {
      try {
        await removeTrialWorktree(trial);
      } catch (error) {
        cleanupError = error instanceof Error ? error.message : "Trial cleanup failed";
      }
    }
    report.prSummary = makeSummary(report);
    report.generatedAt = new Date().toISOString();
    if (cleanupError) {
      report.status = "failed";
      report.message = [report.message, `Owned worktree cleanup error: ${cleanupError}`].filter(Boolean).join("; ");
    }
    if (persistenceError) report.message = [report.message, `Report persistence error: ${persistenceError}`].filter(Boolean).join("; ");
    if (!cleanupError) await rm(tempRoot, { recursive: true, force: true });
    if (reportPath) await writeTrialReport(report, reportPath);
  }

  return report;
}

export async function writeTrialReport(report: UpgradeTrialReport, reportPath: string): Promise<void> {
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}
