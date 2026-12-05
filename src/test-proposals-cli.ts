import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFixtureTestProposals } from "./core/test-proposals.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(root, "reports", "test-proposals.json");

if (process.argv.includes("--help")) {
  process.stdout.write("Usage: npm run test-proposals\n\nDraft static characterization-test ideas for KAVACH's controlled demo fixture. No source or generated tests are executed or modified.\n");
} else {
  try {
    const sourcePath = path.join(root, "fixtures", "vulnerable-demo-app", "index.js");
    const source = await readFile(sourcePath, "utf8");
    const report = buildFixtureTestProposals(source);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    process.stdout.write(`Drafted ${report.proposals.length} characterization-test proposals from the controlled fixture.\n`);
    process.stdout.write(`Report: ${path.relative(root, outputPath)}\n`);
    process.stdout.write("Source and generated tests were not executed; fixture files were not modified. Review every proposal before use.\n");
    for (const item of report.proposals) process.stdout.write(`- ${item.title} (${item.functionName})\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown proposal generation error";
    process.stderr.write(`Could not generate fixture test proposals: ${message}\n`);
    process.exitCode = 1;
  }
}
