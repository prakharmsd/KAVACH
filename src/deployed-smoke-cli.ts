import { compareDeployments } from "./core/deployed-smoke.ts";

const [before, after, marker, ...extra] = process.argv.slice(2);
try {
  if (!before || !after || !marker || extra.length) {
    throw new Error("Usage: npm run verify:deployment -- <baseline-url> <upgrade-url> <expected-response-text>");
  }
  const report = await compareDeployments(before, after, marker);
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.exitCode = report.verdict === "passed" ? 0 : report.verdict === "regression" ? 1 : 2;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Deployment check failed.");
  process.exitCode = 2;
}
