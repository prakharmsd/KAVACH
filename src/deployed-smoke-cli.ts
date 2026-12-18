import { compareDeployments } from "./core/deployed-smoke.ts";
import { saveDeploymentReport } from "./core/deployed-smoke-store.ts";
import { parseArgs } from "node:util";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { save: { type: "boolean" }, forbid: { type: "string" } },
  });
  const [before, after, marker] = positionals;
  if (positionals.length !== 3 || !before || !after || !marker) {
    throw new Error("Usage: npm run verify:deployment -- <baseline-url> <upgrade-url> <expected-response-text> [--forbid <text>] [--save]");
  }
  const report = await compareDeployments(before, after, marker, fetch, values.forbid);
  if (values.save) await saveDeploymentReport(report);
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.exitCode = report.verdict === "passed" ? 0 : report.verdict === "regression" ? 1 : 2;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Deployment check failed.");
  process.exitCode = 2;
}
