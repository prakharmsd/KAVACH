import { compatibilityCopy } from "./core/compatibility-copy.ts";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, rename, readdir } from "node:fs/promises";
import path from "node:path";
import { historicalEstimate, estimateCompatibility } from "./core/compatibility.ts";
import { testPhase, collectTestFiles } from "./core/container-tests.ts";
import { migrateDefaultImport } from "./core/default-import-migration.ts";
import { createHash, randomUUID } from "node:crypto";
import semver from "semver";
import { trialInput } from "./core/project-trial.ts";
import { migrateLodash } from "./core/lodash-migration.ts";
import { migrateUuid } from "./core/uuid-migration.ts";
import { availableProjectChecks, matchingLockfile, readProjectFile, type CheckScript } from "./core/project-check.ts";

const [command, project, name, to, optIn, ...extra] = process.argv.slice(2);
const run = command === "run";
const withTests = run && extra.length === 1 && extra[0] === "--run-project-tests";
const withBuild = run && extra.length === 1 && extra[0] === "--run-project-build";
const checkScript: CheckScript | undefined = withTests ? "test" : withBuild ? "build" : undefined;
if (!["run", "preview"].includes(command) || !project || !name || !to || (extra.length && !checkScript) || (run ? optIn !== "--allow-container" : optIn !== undefined)) {
  console.error("Usage: npm run trial:project -- preview <folder> <package> <version>\n       npm run trial:project -- run <folder> <package> <version> --allow-container [--run-project-tests|--run-project-build]");
  process.exit(2);
}
const root = path.resolve(project);
const dashboardTrial = process.env.KAVACH_DASHBOARD_TRIAL_ID;
if (dashboardTrial && !/^[a-f0-9-]{36}$/.test(dashboardTrial)) throw new Error("Invalid dashboard trial ID");
const out = path.resolve("reports", "project-trials", dashboardTrial || randomUUID());
await mkdir(out, { recursive: true });
const checks: { name: string; exit: number | null; diagnostic: string }[] = [];
const changes: string[] = [];
const evidence = { project: path.basename(root), name, from:"", to, mode: command, checkScript, status: "incomplete", checks, changes, error: "", cohort:"", target:"", compatibility:estimateCompatibility([]), testChecks:{passed:0, planned:checkScript ? 2 : 0, percent:null as number | null} };
async function propose(relative: string, before: string, after: string) {
  if (before === after) return;
  for (const [side, body] of [["before", before], ["after", after]]) {
    const dest = path.join(out, side, relative);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, body);
  }
  changes.push(relative);
}
try {
  const original = await readProjectFile(path.join(root, "package.json"), 1024 * 1024);
  const locked = await matchingLockfile(root, dashboardTrial ? process.env.KAVACH_SCAN_LOCK_DIGEST ?? "" : undefined);
  const manifest = JSON.parse(original);
  const lock = JSON.parse(locked);
  const selection = trialInput(manifest, lock, name, to);
  if (checkScript && !availableProjectChecks(manifest).includes(checkScript)) throw new Error(`A package.json ${checkScript} script is required`);
  evidence.cohort = createHash("sha256").update(JSON.stringify([root,name,semver.major(selection.from),semver.major(to),manifest.scripts?.test])).digest("hex");
  evidence.from = selection.from;
  evidence.target = selection.from + "->" + to;
  manifest[selection.section][name] = to;
  await propose("package.json", original, JSON.stringify(manifest, null, 2) + "\n");
  const uuidUpgrade = name === "uuid" && semver.major(selection.from) < 7 && [7, 8].includes(semver.major(to));
  const lodashUpgrade = name === "lodash" && semver.major(selection.from) === 3 && semver.major(to) === 4;
  const namedExport = name === "minimatch" && semver.major(selection.from) <= 5 && semver.major(to) === 9 ? "minimatch"
    : name === "lru-cache" && semver.major(selection.from) === 6 && semver.major(to) === 10 ? "LRUCache" : undefined;
  if (uuidUpgrade || lodashUpgrade || namedExport) {
    const migrate = uuidUpgrade ? migrateUuid : lodashUpgrade ? migrateLodash : (src: string) => migrateDefaultImport(src,name,namedExport!);
    let bytes = 0;
    let entries = 0;
    async function walk(dir: string) {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (++entries > 20000) throw new Error("Project file limit exceeded");
        if (entry.name.startsWith(".") || ["node_modules", "dist", "build", "coverage", "reports"].includes(entry.name)) continue;
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(file);
        if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name)) {
          const src = await readProjectFile(file, 1024 * 1024);
          bytes += Buffer.byteLength(src);
          if (bytes > 24 * 1024 * 1024) throw new Error("Source limit exceeded");
          await propose(path.relative(root, file), src, migrate(src));
        }
      }
    }
    await walk(root);
  }
  if (run) {
    const id = "kavach-" + randomUUID();
    const runtime = spawnSync("docker", ["info", "--format", "{{.OSType}}"], { encoding: "utf8", timeout: 15000 });
    if (runtime.stdout?.trim() !== "linux") throw new Error("Start Docker with Linux containers to execute this trial");
    // Only dependency manifests enter the container. Source and host credentials stay outside.
    const program = `
      const fs = require("node:fs"), cp = require("node:child_process");
      const [manifest, lock, section, name, to] = JSON.parse(fs.readFileSync(0, "utf8"));
      fs.writeFileSync("package.json", manifest); fs.writeFileSync("package-lock.json", lock);
      function check(args) {
        const r = cp.spawnSync("npm", args, {encoding:"utf8",timeout:90000});
        console.error(args.join(" "), "exit", r.status);
        if(r.status !== 0) { console.error(r.stderr); process.exit(1); }
      }
      check(["ci","--ignore-scripts","--no-audit","--no-fund"]);
      const pkg=JSON.parse(manifest); pkg[section][name]=to; fs.writeFileSync("package.json",JSON.stringify(pkg));
      check(["install","--ignore-scripts","--no-audit","--no-fund"]);
      check(["ls","--depth=0"]);
      console.log(fs.readFileSync("package-lock.json","utf8"));
    `;
    try {
      const result = spawnSync("docker", ["run", "--rm", "--name", id, "-i", "--read-only", "--user", "1000:1000",
        "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=128", "--memory=1g", "--cpus=1",
        "--tmpfs", "/tmp:rw,nosuid,nodev,size=768m", "-w", "/tmp", "-e", "HOME=/tmp", "node:24-bookworm-slim",
        "node", "-e", program], { input: JSON.stringify([original, locked, selection.section, name, to]), encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 300000 });
      checks.push({ name: "Docker npm baseline install, upgrade install and dependency tree", exit: result.status, diagnostic: result.stderr ?? String(result.error) });
      if (result.status !== 0) throw new Error("Container trial failed. See report diagnostics.");
      if (JSON.parse(result.stdout).packages["node_modules/" + name]?.version !== to) throw new Error("Resolved version differs from target");
      await propose("package-lock.json", locked, result.stdout.trimEnd() + "\n");
    } finally { spawnSync("docker", ["rm", "-f", id], { timeout: 15000 }); }
  }
  if (checkScript) {
    const source = await collectTestFiles(root, checkScript);
    const checkCommand = withBuild ? "npm run build" : "npm test";
    const docker = (args: string[], input?: string, label?: string) => {
      const result = spawnSync("docker",args,{input,encoding:"utf8",timeout:180000,maxBuffer:8*1024*1024});
      if (label) checks.push({name:label,exit:result.status,diagnostic:((result.stdout ?? "") + (result.stderr ?? "")).slice(-16000)});
      if (result.status !== 0) throw new Error((label ?? args[0]) + " failed: " + (result.error?.message ?? result.stderr?.slice(-2000)));
      if (label?.endsWith(checkCommand)) evidence.testChecks.passed++;
      return result.stdout;
    };
    testPhase(docker,"baseline","kavach-"+randomUUID(),original,locked,source,checkScript);
    for (const file of changes) {
      if (file !== "package.json" && file !== "package-lock.json") source[file.split(path.sep).join("/")] = await readFile(path.join(out,"after",file),"utf8");
    }
    testPhase(docker,"upgrade","kavach-"+randomUUID(),JSON.stringify(manifest),await readFile(path.join(out,"after/package-lock.json"),"utf8"),source,checkScript);
    if (withTests) evidence.compatibility = await historicalEstimate(path.dirname(out),evidence.cohort,evidence.target);
  }
  evidence.status = withTests ? "project-tests-passed" : withBuild ? "project-builds-passed" : run ? "dependency-checks-passed" : "preview";
} catch (err) {
  evidence.error = String(err);
  process.exitCode = 1;
} finally {
  if (changes.length) {
    const diff = spawnSync("git", ["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--", "before", "after"], { cwd: out, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    if (diff.status === 1) await writeFile(path.join(out, "proposal.diff"), diff.stdout);
    else { evidence.error += " Could not generate proposal.diff"; evidence.status = "incomplete"; process.exitCode = 1; }
  }
  if (checkScript) evidence.testChecks.percent = withTests ? 50 * evidence.testChecks.passed : null;
  await writeFile(path.join(out, "report.json"), JSON.stringify(evidence, null, 2));
  if (withTests) {
    const latest = path.resolve("reports/latest-project-test.json");
    const temporary = latest + "." + randomUUID() + ".tmp";
    const {project,name,from,to,status,testChecks,compatibility} = evidence;
    await writeFile(temporary,JSON.stringify({project,name,from,to,status,testChecks,compatibility}));
    await rename(temporary,latest);
  }
  if (checkScript) {
    const copy = compatibilityCopy(evidence);
    console.log(copy.tests, copy.headline, copy.basis);
  }
  console.log(evidence.status, evidence.error, out);
}
