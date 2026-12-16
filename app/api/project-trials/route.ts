import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { loadStoredScan } from "@/core/scan-history";
import { availableProjectChecks, matchingLockfile, projectCheckFlags, projectCheckScripts, readProjectFile } from "@/core/project-check";
import { ciInputs } from "@/core/ci-upgrade";
import { parentTrialChoice } from "@/core/upgrade-suggestions";
import { analyzeVulnerablePackageImports } from "@/core/impact-analysis";
import { workspaceManifests, workspacePath } from "@/core/docker-workspaces";
import { dispatchCiRun, loadCiRun, readAndSaveCiStatus } from "@/core/ci-upgrade-store";
import { recordDockerTrial } from "@/core/dashboard-trial";
import { checkCiAdvisories } from "@/core/ci-advisory-evidence";

const run = promisify(execFile);
const trialCli = path.resolve("src/project-trial-cli.ts");
let running = false;

export async function POST(request: Request) {
  const fail = (error: string, status: number) => Response.json({ error }, { status });
  const origin = URL.canParse(request.headers.get("origin") ?? "") ? new URL(request.headers.get("origin")!) : null;
  if (!origin || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
    origin.host !== request.headers.get("host") || request.headers.get("content-type") !== "application/json")
    return fail("Open KAVACH on localhost to start a project trial.", 403);
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 8192) return fail("Invalid trial request size.", 400);
  const data = await request.json().catch(() => null);
  if (data?.action === "ci-start" || data?.action === "ci-status" || data?.action === "ci-advisories") {
    const scan = typeof data.scanId === "string" ? await loadStoredScan(data.scanId) : null;
    if (!scan?.lockDigest || scan.fileName !== "package-lock.json") return fail("Scan an npm package-lock.json first.", 400);
    try {
      if (data.action !== "ci-start") {
        const record = await loadCiRun(scan.id);
        if (!record) return fail("No CI trial saved for this scan.", 404);
        if (data.action === "ci-status" && data.attempt !== undefined) {
          if (!Number.isSafeInteger(data.attempt) || data.attempt < 1) return fail("Choose a valid workflow attempt.", 400);
          const run = data.runId === record.id ? record : record.previous.find(run => run.id === data.runId);
          if (!run) return fail("This workflow run is not saved for the scan.", 404);
          return Response.json(await readAndSaveCiStatus(scan.id, run, data.attempt));
        }
        if (data.runId !== undefined && data.runId !== record.id) {
          return fail("A newer CI trial was saved. Refresh this report to view it.", 409);
        }
        if (data.action === "ci-status") return Response.json(await readAndSaveCiStatus(scan.id, record));
        if (data.runId !== record.id || !Number.isSafeInteger(data.attempt) || data.attempt < 1) {
          return fail("Choose the completed CI attempt to verify.", 400);
        }
        return Response.json(await checkCiAdvisories(scan.id, scan.report.target.name, scan.lockDigest, record, data.attempt, data.refresh === true));
      }
      const input = ciInputs(data);
      if (!input) return fail("Check the repository, project path, dependency, version and smoke check fields. Approve the CI run before starting it.", 400);
      const parent = parentTrialChoice(scan, { finding: data.findingPath, parent: input.name, target: input.to });
      return Response.json(await dispatchCiRun(scan.id, scan.lockDigest, { ...input, findingPath: parent?.findingPath }));
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Could not access the CI trial.", 502);
    }
  }
  if (data?.action !== undefined && data.action !== "inspect" && data.action !== "inspect-impact") return fail("Unsupported trial action.", 400);
  if (![data?.scanId, data?.folder].every(v => typeof v === "string" && v.trim()))
    return fail("Choose a project folder and saved scan.", 400);
  if (!path.isAbsolute(data.folder) || /^(?:[\\/]{2}|\\)/.test(data.folder))
    return fail("Enter an absolute local project folder path.", 400);
  const scan = await loadStoredScan(data.scanId);
  if (!scan?.lockDigest || scan.fileName !== "package-lock.json") return fail("Scan this project's package-lock.json again before starting a trial.", 400);
  if (data.action === "inspect-impact") {
    try {
      await matchingLockfile(data.folder, scan.lockDigest);
      const entry = typeof data.entry === "string" && data.entry.length <= 400 ? data.entry : undefined;
      const analysis = await analyzeVulnerablePackageImports(data.folder, scan.report, scan.id, entry);
      return Response.json({ status: analysis.analysisStatus, entry: analysis.entry, packages: analysis.packages.filter(item => item.referenceCount > 0)
        .slice(0, 20).map(item => ({ ...item, sourceFiles: item.sourceFiles.slice(0, 8) })) });
    } catch (error) {
      return fail(error instanceof Error && error.message.includes("differs from the saved scan") ? error.message :
        "Choose a readable local folder with the matching package-lock.json.", 400);
    }
  }
  const workspace = data.workspace;
  if (workspace !== undefined && (typeof workspace !== "string" || !workspacePath(workspace))) return fail("Enter a workspace path relative to the project folder.", 400);
  if (data.action === "inspect") {
    try {
      const lock = await matchingLockfile(data.folder, scan.lockDigest);
      const rootManifest = JSON.parse(await readProjectFile(path.join(data.folder, "package.json"), 1024 * 1024));
      if (rootManifest.workspaces && !workspace) return fail("Choose a workspace in this npm project.", 400);
      const text = workspace && rootManifest.workspaces ? (await workspaceManifests(data.folder, JSON.parse(lock)))[workspace + "/package.json"] : undefined;
      if (workspace && !text) return fail("The workspace is not linked in the scanned lockfile.", 400);
      const manifest = text ? JSON.parse(text) : rootManifest;
      return Response.json({ checks: availableProjectChecks(manifest) });
    } catch (error) {
      const message = error instanceof Error && error.message.includes("differs from the saved scan")
        ? error.message : "Select the folder containing the scanned package-lock.json and a readable package.json.";
      return fail(message, 400);
    }
  }
  const script = projectCheckScripts.find(check => check === (data.script ?? "test"));
  if (data.approved !== true || ![data.name, data.to].every(v => typeof v === "string" && v.trim()) || !script)
    return fail("Choose a package, version and check, then approve the Docker trial.", 400);
  if (running) return fail("A dashboard trial is already running.", 409);
  running = true;
  const id = randomUUID();
  try {
    try {
      await run(process.execPath, ["--experimental-strip-types", trialCli,
        "run", data.folder, data.name, data.to, "--allow-container", projectCheckFlags[script], ...(workspace ? ["--workspace=" + workspace] : [])], {
        env: { ...process.env, KAVACH_DASHBOARD_TRIAL_ID: id, KAVACH_SCAN_LOCK_DIGEST: scan.lockDigest },
        cwd: process.cwd(),
        windowsHide: true,
      });
    } catch {
      // The CLI also writes evidence for failed trials.
      await access(path.resolve("reports", "project-trials", id, "report.json"));
    }
    await recordDockerTrial(scan.id, id);
    return Response.json({ id });
  } catch {
    return fail("The trial could not save a report. Check that KAVACH can run its project trial CLI and write local reports.", 500);
  } finally {
    running = false;
  }
}
