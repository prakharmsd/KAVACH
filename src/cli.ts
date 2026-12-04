import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanNpmProject } from "./core/scan.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage(): void {
  console.log(`Kavach-PR — npm security upgrade evidence\n\nUsage:\n  npm run scan -- [project-directory]\n\nScans package-lock.json v2/v3 (read-only) and sends package names and versions to OSV.dev.\nThe report is written to reports/audit-report.json for the local dashboard.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }

  const targetPath = path.resolve(args[0] ?? path.join(projectRoot, "fixtures/vulnerable-demo-app"));
  const report = await scanNpmProject(targetPath);
  const reportPath = path.join(projectRoot, "reports", "audit-report.json");
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(`Scan status: ${report.status}`);
  console.log(`Packages scanned: ${report.packagesScanned}`);
  console.log(`Vulnerable packages: ${report.vulnerablePackages}`);
  console.log(`Report: ${reportPath}`);
  if (report.error) {
    console.error(`Scan incomplete: ${report.error}`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unexpected scan failure");
  process.exitCode = 1;
});
