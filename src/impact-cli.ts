import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeVulnerablePackageImports } from "./core/impact-analysis.ts";
import { scanNpmProject } from "./core/scan.ts";
import { saveScanRecord } from "./core/scan-history.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage(): void {
  console.log(`KAVACH — read-only source import impact report\n\nUsage:\n  npm run impact -- [project-directory] [--entry=src/index.ts]\n\nScans the npm lockfile and parses JS/TS source for references to packages with findings. An entry file enables static runtime import tracing.\nOnly package coordinates go to OSV.dev or the npm Registry fallback. Project source stays local and is never executed.`);
}

async function writeReport(filePath: string, contents: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, contents, "utf8");
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) { usage(); return; }
  const entries = args.filter(argument => argument.startsWith("--entry="));
  const directories = args.filter(argument => !argument.startsWith("--entry="));
  const entry = entries[0]?.slice("--entry=".length);
  if (directories.length > 1 || entries.length > 1 || entry === "" || directories.some(argument => argument.startsWith("-"))) {
    usage();
    process.exitCode = 2;
    return;
  }

  const projectPath = path.resolve(directories[0] ?? path.join(projectRoot, "fixtures/vulnerable-demo-app"));
  const scan = await scanNpmProject(projectPath);
  const stored = await saveScanRecord(scan, "package-lock.json", path.join(projectRoot, "reports"));
  const impact = await analyzeVulnerablePackageImports(projectPath, scan, stored.id, entry);
  const outputPath = path.join(projectRoot, "reports", "impact-report.json");
  await writeReport(outputPath, `${JSON.stringify(impact, null, 2)}\n`);

  console.log(`Scan status: ${impact.scan.status}`);
  console.log(`Source analysis: ${impact.analysisStatus} (${impact.sourceFilesAnalyzed} files, ${impact.sourceFilesSkipped} skipped)`);
  if (impact.entry) console.log(`Entry trace: ${impact.entry.file} (${impact.entry.status})`);
  for (const item of impact.packages) {
    console.log(`${item.packageName}@${item.installedVersions.join(", ")}: ${item.referenceCount} direct reference(s) in ${item.sourceFiles.length} source file(s)`);
    for (const sourceFile of item.sourceFiles) console.log(`  ${sourceFile}`);
    if (item.entryTrace) console.log(`  Entry path: ${item.entryTrace.join(" → ")} → ${item.packageName}`);
  }
  console.log(`Impact report: ${outputPath}`);
  for (const note of impact.notes) console.log(`Note: ${note}`);
  if (scan.status === "incomplete") process.exitCode = 1;
  if (impact.analysisStatus === "partial" || impact.entry?.status === "unavailable") process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unexpected impact analysis failure");
  process.exitCode = 1;
});
