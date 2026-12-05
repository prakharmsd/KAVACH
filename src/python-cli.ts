import path from "node:path";
import { fileURLToPath } from "node:url";
import { saveScanRecord } from "./core/scan-history.ts";
import { scanPythonProject } from "./core/python-scan.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage(): void {
  console.log(`KAVACH — read-only PyPI dependency scan\n\nUsage:\n  npm run scan:pypi -- [project-directory]\n\nReads requirements.txt containing exact name==version pins. KAVACH sends package coordinates to OSV.dev only; it never runs project code.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) { usage(); return; }
  if (args.length > 1 || args.some((argument) => argument.startsWith("-"))) { usage(); process.exitCode = 2; return; }
  const targetPath = path.resolve(args[0] ?? path.join(projectRoot, "fixtures/python-demo-app"));
  const report = await scanPythonProject(targetPath);
  const stored = await saveScanRecord(report, "requirements.txt", path.join(projectRoot, "reports"));
  console.log(`Scan status: ${report.status}`);
  console.log(`Packages scanned: ${report.packagesScanned}`);
  console.log(`Vulnerable packages: ${report.vulnerablePackages}`);
  if (report.dataSource) console.log(`Data source: ${report.dataSource}`);
  console.log(`Scan ID: ${stored.id}`);
  console.log(`Report: ${path.join(projectRoot, "reports", "audit-report.json")}`);
  if (report.error) { console.error(`Scan incomplete: ${report.error}`); process.exitCode = 1; }
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Unexpected scan failure"); process.exitCode = 1; });
