import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTrialOptions } from "./core/trial-options.ts";
import { runControlledFixtureTrial, writeTrialReport } from "./core/trial.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const usage = "Usage: npm run trial -- [--package <direct-fixture-dependency> --version <exact-version>]";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`${usage}\n\nRuns only against KAVACH's bundled fixture in an isolated temporary Git worktree. Lifecycle scripts are disabled during dependency install.`);
    return;
  }
  const options = parseTrialOptions(args);
  const reportPath = path.join(projectRoot, "reports", "trial-report.json");
  const report = await runControlledFixtureTrial(reportPath, options);
  await writeTrialReport(report, reportPath);
  console.log(`Trial status: ${report.status}`);
  console.log(`Upgrade: ${report.package.name} ${report.package.from} -> ${report.package.to}`);
  console.log(`Report: ${reportPath}`);
  if (report.message) console.error(report.message);
  if (report.status !== "passed") process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unexpected trial failure");
  console.error(usage);
  process.exitCode = 1;
});
