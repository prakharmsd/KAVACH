import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dockerVerdict } from "./core/upgrade-verdict.ts";

const npm = process.env.npm_execpath ?? "";
if (!npm) throw new Error("Run this demo with npm run demo:regression.");

const fixture = path.resolve("fixtures/regression-demo");
const demo = await mkdtemp(path.join(os.tmpdir(), "kavach-regression-demo-"));
const from = "3.10.1";
const to = "4.17.21";
const checks: { name: string; exit: number | null; diagnostic: string }[] = [];
let error = "";
let status = "incomplete";

function check(name: string, args: string[]) {
  const result = spawnSync(process.execPath, [npm, ...args], {
    cwd: demo, encoding: "utf8", windowsHide: true, timeout: 60_000,
  });
  const diagnostic = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n").slice(-8000);
  checks.push({ name, exit: result.status, diagnostic });
  return result.status;
}

async function verifyInstalled(version: string) {
  const manifest = JSON.parse(await readFile(path.join(demo, "node_modules", "lodash", "package.json"), "utf8")) as { version?: string };
  if (manifest.version !== version) throw new Error("The installed Lodash version did not match " + version);
}

const installFlags = ["--ignore-scripts", "--no-audit", "--no-fund", "--fetch-retries=0"];
try {
  for (const file of ["package.json", "package-lock.json", "labels.test.cjs"]) {
    await copyFile(path.join(fixture, file), path.join(demo, file));
  }
  if (check("baseline npm ci", ["ci", ...installFlags]) !== 0) throw new Error("The baseline dependency install failed.");
  await verifyInstalled(from);
  if (check("baseline npm test", ["--ignore-scripts", "test"]) !== 0) throw new Error("The baseline project-label check failed.");
  if (check("upgrade npm install", ["install", "lodash@" + to, "--save-exact", ...installFlags]) !== 0) {
    throw new Error("The proposed dependency install failed.");
  }
  await verifyInstalled(to);
  if (check("upgrade npm test", ["--ignore-scripts", "test"]) === 0) status = "project-tests-passed";
} catch (failure) {
  error = failure instanceof Error ? failure.message : "The fixture trial did not complete.";
} finally {
  await rm(demo, { recursive: true, force: true });
}

const verdict = dockerVerdict({ status, checks, error });
const expectedFailure = checks.some(check => check.name === "upgrade npm test" && check.exit === 1 &&
  check.diagnostic.includes("lodash.pluck is not a function"));
const report = { name: "lodash", from, to, recordedAt: new Date().toISOString(), checks, verdict };
const reportPath = path.resolve("reports", "regression-demo.json");
const temporary = reportPath + "." + randomUUID();
await mkdir(path.dirname(reportPath), { recursive: true });
try {
  await writeFile(temporary, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  await rename(temporary, reportPath);
} finally {
  await unlink(temporary).catch(() => undefined);
}
console.log(verdict.title + " · " + verdict.reason);
for (const result of checks) console.log(result.name + " · " + (result.exit === null ? "no exit status" : "exit " + result.exit));
console.log("Evidence saved at " + reportPath);
if (!expectedFailure || verdict.tone !== "regression") process.exitCode = 1;
