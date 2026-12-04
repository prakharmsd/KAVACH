import path from "node:path";
import { fileURLToPath } from "node:url";
import { saveScanRecord } from "./core/scan-history.ts";
import { scanNpmProject } from "./core/scan.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage(): void {
  console.log(`KAVACH — npm security upgrade evidence\n\nUsage:\n  npm run scan -- [project-directory]\n\nScans package-lock.json v2/v3 (read-only), querying OSV.dev and falling back to npm Registry advisories.\nOnly package names and versions are sent to those services; the full lockfile stays local.\nThe latest report and scan history are kept locally for the dashboard.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }

  const targetPath = path.resolve(args[0] ?? path.join(projectRoot, "fixtures/vulnerable-demo-app"));
  const report = await scanNpmProject(targetPath);
  const stored = await saveScanRecord(report, "package-lock.json", path.join(projectRoot, "reports"));
  const reportPath = path.join(projectRoot, "reports", "audit-report.json");

  console.log(`Scan status: ${report.status}`);
  console.log(`Packages scanned: ${report.packagesScanned}`);
  console.log(`Vulnerable packages: ${report.vulnerablePackages}`);
  if (report.dataSource) console.log(`Data source: ${report.dataSource}`);
  console.log(`Scan ID: ${stored.id}`);
  console.log(`Report: ${reportPath}`);
  if (report.error) {
    console.error(`Scan incomplete: ${report.error}`);
    for (const providerError of report.providerErrors ?? []) console.error(providerError);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unexpected scan failure");
  process.exitCode = 1;
});
