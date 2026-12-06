import { readFile } from "node:fs/promises";
import { offlineGo } from "./core/go-offline.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { saveScanRecord } from "./core/scan-history.ts";
import { scanGoSumProject } from "./core/go-scan.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const offline = process.argv[2] === "--offline";
const args = process.argv.slice(offline ? 3 : 2);
if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write("KAVACH — read-only Go module scan\n\nUsage:\n  npm run scan:go -- [--offline] <project-directory>\n\nReads go.sum module coordinates and queries OSV.dev. Retained go.sum versions may be included; verify findings against the active module graph. No Go commands or project code are run.\n");
} else if (args.length > 1 || args.some((argument) => argument.startsWith("-"))) {
  process.stderr.write("Usage: npm run scan:go -- [--offline] <project-directory>\n");
  process.exitCode = 2;
} else {
  const targetPath = path.resolve(args[0] ?? process.cwd());
  const report = offline ? await offlineGo(await readFile(path.join(targetPath, "go.sum"), "utf8"), path.basename(targetPath)) : await scanGoSumProject(targetPath);
  const stored = await saveScanRecord(report, "go.sum", path.join(projectRoot, "reports"));
  process.stdout.write(`Scan status: ${report.status}\nPackages scanned: ${report.packagesScanned}\nVulnerable packages: ${report.vulnerablePackages}\n`);
  if (report.dataSource) process.stdout.write(`Data source: ${report.dataSource}\n`);
  process.stdout.write(`Scan ID: ${stored.id}\nReport: ${path.join(projectRoot, "reports", "audit-report.json")}\n`);
  if (report.error) { process.stderr.write(`Scan incomplete: ${report.error}\n`); process.exitCode = 1; }
}
