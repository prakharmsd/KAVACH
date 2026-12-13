import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { ciChecks, ciProgress, githubCliError, type CiProjectSettings, type CiRun, type CiRunRecord, type CiStatus } from "./ci-upgrade.ts";
import { loadStoredScan } from "./scan-history.ts";

const exec = promisify(execFile);
const running = new Set<string>();

async function gh<T>(endpoint: string, args: string[] = []): Promise<T> {
  try {
    const { stdout } = await exec("gh", ["api", "--hostname", "github.com", "-H", "X-GitHub-Api-Version: 2026-03-10", endpoint, ...args],
      { timeout: 20_000, maxBuffer: 1024 * 1024, windowsHide: true });
    return JSON.parse(stdout) as T;
  } catch (error) {
    throw new Error(githubCliError(error, args.includes("POST")));
  }
}

function recordPath(scanId: string, reportsDirectory = path.resolve("reports")) {
  if (!/^[a-f0-9-]{36}$/.test(scanId)) throw new Error("Invalid scan ID");
  return path.join(reportsDirectory, "scans", scanId + ".ci.json");
}

export async function loadCiRun(scanId: string, reportsDirectory?: string): Promise<CiRunRecord | null> {
  try {
    const file = recordPath(scanId, reportsDirectory);
    const [contents, metadata] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    const stored = JSON.parse(contents) as CiRun & Partial<CiRunRecord>;
    return { ...stored, recordedAt: stored.recordedAt ?? metadata.mtimeMs, previous: stored.previous ?? [] };
  }
  catch { return null; }
}

export async function loadCiProjectSettings(digest: string, excluding: string): Promise<CiProjectSettings | null> {
  const directory = path.resolve("reports", "scans");
  const files = await readdir(directory).catch(() => []);
  const records = await Promise.all(files.filter(file => /^[a-f0-9-]{36}\.ci\.json$/.test(file)).map(async file => {
    const id = file.slice(0, -8);
    if (id === excluding) return null;
    const scan = await loadStoredScan(id);
    return scan?.lockDigest === digest ? loadCiRun(id) : null;
  }));
  const latest = records.filter(record => record !== null).sort((left, right) => right.recordedAt - left.recordedAt)[0];
  if (!latest) return null;
  const { repo, ref, project, page, ready, click, expected, checkTitle, scripts, apiPath, apiExpected, framework, workspace } = latest;
  return { repo, ref, project, page, ready, click, expected, checkTitle, scripts, apiPath, apiExpected, framework, workspace };
}

export async function dispatchCiRun(scanId: string, digest: string, input: Omit<CiRun, "id">): Promise<CiRunRecord> {
  if (running.has(scanId)) throw new Error("A workflow dispatch is already in progress for this scan.");
  running.add(scanId);
  const target = recordPath(scanId);
  const temporary = target + "." + randomUUID();
  try {
    const { repo, ref, project, name, to, page, ready, click, expected, scripts, apiPath, apiExpected, framework, workspace } = input;
    const fields = { project, name, to, page, ready, click, expected,
      ...(scripts || apiPath || (framework && framework !== "vite") || workspace ? { required_checks: JSON.stringify({ scripts, apiPath, apiExpected, framework, workspace }) } : {}) };
    const response = await gh<{ workflow_run_id: number }>(`repos/${repo}/actions/workflows/kavach-frontend.yml/dispatches`, [
      "--method", "POST", "-f", `ref=${ref}`, "-F", "return_run_details=true",
      ...Object.entries({ ...fields, digest }).flatMap(([key, value]) => ["-f", `inputs[${key}]=${value}`]),
    ]);
    if (!Number.isSafeInteger(response.workflow_run_id) || response.workflow_run_id < 1) throw new Error("GitHub did not return a workflow run ID. Check Actions before retrying.");
    const prior = await loadCiRun(scanId);
    const previous: CiRunRecord["previous"] = [];
    if (prior) {
      const { previous: earlier, ...recent } = prior;
      previous.push(recent, ...earlier);
    }
    const record = { ...input, id: response.workflow_run_id, recordedAt: Date.now(), previous };
    await writeFile(temporary, JSON.stringify(record), { flag: "wx" });
    await rename(temporary, target);
    return record;
  } finally {
    running.delete(scanId);
    await unlink(temporary).catch(() => undefined);
  }
}

export async function readCiStatus(run: CiRun, attempt?: number): Promise<CiStatus> {
  const endpoint = `repos/${run.repo}/actions/runs/${run.id}`;
  if (attempt !== undefined && (!Number.isSafeInteger(attempt) || attempt < 1)) throw new Error("Choose a valid workflow attempt.");
  const workflow = await gh<Pick<CiStatus, "status" | "conclusion"> & {
    run_attempt: number; head_sha: string; created_at: string; run_started_at?: string; updated_at: string;
  }>(attempt === undefined ? endpoint : `${endpoint}/attempts/${attempt}`);
  const result = await gh<{ jobs: Parameters<typeof ciProgress>[0] }>(`${endpoint}/attempts/${workflow.run_attempt}/jobs`);
  return { status: workflow.status, conclusion: workflow.conclusion, runAttempt: workflow.run_attempt,
    commit: workflow.head_sha, createdAt: workflow.run_started_at ?? workflow.created_at, completedAt: workflow.status === "completed" ? workflow.updated_at : undefined,
    checks: ciChecks(result.jobs), jobs: ciProgress(result.jobs) };
}

export async function readAndSaveCiStatus(scanId: string, run: CiRun, attempt?: number): Promise<CiStatus> {
  const status = await readCiStatus(run, attempt);
  if (status.status !== "completed" || !Number.isSafeInteger(status.runAttempt) || !await loadStoredScan(scanId)) return status;
  const file = path.join(path.dirname(recordPath(scanId)), `${scanId}.${run.id}.${status.runAttempt}.ci-status.json`);
  const temporary = file + "." + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify(status), { flag: "wx" });
    await rename(temporary, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
  return status;
}
