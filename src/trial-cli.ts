import path from "node:path";
import { fileURLToPath } from "node:url";
import { runControlledFixtureTrial, writeTrialReport } from "./core/trial.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main(): Promise<void> {
  const reportPath = path.join(projectRoot, "reports", "trial-report.json");
  const report = await runControlledFixtureTrial(reportPath);
  await writeTrialReport(report, reportPath);
  console.log(`Trial status: ${report.status}`);
  console.log(`Upgrade: ${report.package.name} ${report.package.from} -> ${report.package.to}`);
  console.log(`Report: ${reportPath}`);
  if (report.message) console.error(report.message);
  if (report.status !== "passed") process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unexpected trial failure");
  process.exitCode = 1;
});
