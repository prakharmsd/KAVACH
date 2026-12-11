import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { candidateDemoPath, projectListCheck, workspaceBuildCheck } from "./core/candidate-demo.ts";
import { saveCandidateReplay } from "./core/candidate-demo-capture.ts";
import { scanNpmLockText } from "./core/upload-scan.ts";
import { compareUpgradeAdvisories } from "./core/upgrade-advisories.ts";
import type { UpgradeVerdict } from "./core/upgrade-verdict.ts";

const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run this fixture with npm run demo:candidates.");
const [command, chrome, ...extra] = process.argv.slice(2);
if (command && (command !== "--record-replay" || !chrome || !path.isAbsolute(chrome) || extra.length)) {
  throw new Error("Usage: npm run demo:candidates [-- --record-replay <absolute Chrome executable path>]");
}

const fixture = path.resolve("fixtures/candidate-demo");
const dependency = "minimatch";
const baselineVersion = "3.1.1";
const candidateVersions = ["3.1.5", "11.0.12"];
const title = "Controlled project-list fixture";
const manifest = JSON.parse(await readFile(path.join(fixture, "package.json"), "utf8"));
const scratchParent = await realpath(os.tmpdir());
const scratch = await mkdtemp(path.join(scratchParent, "kavach-candidate-demo-"));

async function run(version: string) {
  const directory = path.join(scratch, version);
  await mkdir(directory);
  for (const file of ["build.cjs", "workspace.cjs", "project-list.test.cjs"]) {
    await copyFile(path.join(fixture, file), path.join(directory, file));
  }
  const lock = await readFile(path.join(fixture, "locks", `${version}.json`), "utf8");
  await writeFile(path.join(directory, "package-lock.json"), lock);
  await writeFile(path.join(directory, "package.json"), JSON.stringify({ ...manifest, dependencies: { [dependency]: version } }));

  const checks: { name: string; exit: number | null; diagnostic: string }[] = [];
  function check(name: string, args: string[], capturePath?: string) {
    const result = spawnSync(process.execPath, [npm!, ...args], {
      cwd: directory, encoding: "utf8", timeout: 60_000, windowsHide: true,
      env: { ...process.env, KAVACH_CAPTURE_PROJECT_LIST: capturePath },
    });
    const diagnostic = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n").slice(-8000);
    checks.push({ name, exit: result.status, diagnostic });
    return result.status;
  }

  let installedVersion: string | undefined;
  let setupError: string | undefined;
  if (check("Install pinned dependencies", ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--fetch-retries=0"]) === 0) {
    const installed = JSON.parse(await readFile(path.join(directory, "node_modules", dependency, "package.json"), "utf8")) as { version?: string };
    installedVersion = installed.version;
    if (installedVersion !== version) setupError = "The installed version differs from the pinned version.";
    else if (check(workspaceBuildCheck, ["--ignore-scripts", "run", "build"]) === 0) {
      check(projectListCheck, ["--ignore-scripts", "test"], chrome ? path.join(directory, "project-list.html") : undefined);
    }
  } else setupError = "The fixture install failed.";

  return { version, installedVersion, setupError, checks, audit: await scanNpmLockText(lock, title) };
}

function passed(result: Awaited<ReturnType<typeof run>>, name: string) {
  return result.checks.some(check => check.name === name && check.exit === 0);
}

function recordedRun<T extends Awaited<ReturnType<typeof run>>>(result: T) {
  const { audit, ...trial } = result;
  return { ...trial, audit: { status: audit.status, dataSource: audit.dataSource, generatedAt: audit.generatedAt,
    packagesScanned: audit.packagesScanned, vulnerablePackages: audit.vulnerablePackages,
    advisoryIds: [...new Set(audit.findings.flatMap(item => item.vulnerabilities.map(advisory => advisory.id)))],
    error: audit.error, providerErrors: audit.providerErrors,
  } };
}

try {
  const baseline = await run(baselineVersion);
  const candidates = [];
  for (const version of candidateVersions) {
    const candidate = await run(version);
    const advisories = compareUpgradeAdvisories(baseline.audit, candidate.audit);
    const listResult = candidate.checks.find(check => check.name === projectListCheck);
    const regression = passed(baseline, projectListCheck) && listResult?.exit === 1 &&
      listResult.diagnostic.includes("Signed-in project list returned HTTP 500.") && listResult.diagnostic.includes("minimatch is not a function");
    const cleared = advisories.status === "complete" && advisories.cleared.some(item => item.name === dependency) &&
      advisories.remaining.length === 0 && advisories.introduced.length === 0;
    const verdict: UpgradeVerdict = regression ? {
      tone: "regression", title: "Regression detected", reason: "The project list opened before the upgrade and returned HTTP 500 afterward.",
      firstFailure: { category: "Post-upgrade regression", step: projectListCheck },
    } : passed(baseline, projectListCheck) && passed(candidate, projectListCheck) && cleared ? {
      tone: "ready", title: "Ready for review", reason: "The known baseline advisories cleared and the signed-in list opened before and after the upgrade.",
    } : {
      tone: "inconclusive", title: "Inconclusive", reason: candidate.setupError ?? "The trial is missing passing workflow checks or verified advisory clearance.",
    };
    candidates.push({ ...candidate, advisories, verdict });
  }

  const report = { schemaVersion: 1, fixture: title, recordedAt: new Date().toISOString(), dependency,
    baseline: recordedRun(baseline), candidates: candidates.map(recordedRun),
  };
  const reportFile = path.resolve(candidateDemoPath);
  const temporaryFile = `${reportFile}.${randomUUID()}.tmp`;
  await mkdir(path.dirname(reportFile), { recursive: true });
  try {
    await writeFile(temporaryFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    await rename(temporaryFile, reportFile);
  } finally {
    await unlink(temporaryFile).catch(() => undefined);
  }

  const [passing, breaking] = candidates;
  const sharedClearance = passing.advisories.status === "complete" && breaking.advisories.status === "complete" &&
    passing.advisories.cleared.some(item => item.name === dependency && breaking.advisories.status === "complete" &&
      breaking.advisories.cleared.some(other => other.name === item.name && other.id === item.id));
  for (const candidate of candidates) console.log(`${dependency} ${candidate.version} · ${candidate.verdict.title} · ${candidate.verdict.reason}`);
  console.log(`Evidence saved at ${reportFile}`);
  if (!sharedClearance || passing.verdict.tone !== "ready" || breaking.verdict.tone !== "regression") process.exitCode = 1;
  else if (chrome) console.log(`Offline replay saved at ${await saveCandidateReplay(chrome, scratch, report)}`);
} finally {
  if (path.dirname(await realpath(scratch)) === scratchParent) await rm(scratch, { recursive: true, force: true });
}
