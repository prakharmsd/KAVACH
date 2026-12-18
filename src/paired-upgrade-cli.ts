import { open } from "node:fs/promises";
import path from "node:path";
import { verifyPairedUpgrade } from "./core/paired-upgrade.ts";
import { MAX_LOCKFILE_BYTES } from "./core/upload-scan.ts";

async function readLock(file: string) {
  const handle = await open(file, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_LOCKFILE_BYTES) throw new Error("Choose a regular lockfile up to 8 MiB");
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) throw new Error("Lockfile changed while it was being read");
    return bytes.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
}

try {
  const [baselineFile, candidateFile, name, expectedVersion, baselineUrl, candidateUrl, marker, ...extra] = process.argv.slice(2);
  if (!baselineFile || !candidateFile || !name || !expectedVersion || !baselineUrl || !candidateUrl || !marker || extra.length) {
    throw new Error("Usage: npm run trial:paired -- <baseline-lockfile> <candidate-lockfile> <package> <candidate-version> <baseline-url> <candidate-url> <expected-text>");
  }
  const fileName = path.basename(baselineFile);
  if (fileName !== path.basename(candidateFile)) throw new Error("Both lockfiles must have the same supported filename");
  const [baseline, candidate] = await Promise.all([readLock(baselineFile), readLock(candidateFile)]);
  const report = await verifyPairedUpgrade({ fileName, name, expectedVersion, baseline, candidate, baselineUrl, candidateUrl, marker });
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.exitCode = report.verdict === "checks-passed" ? 0 : report.verdict === "inconclusive" ? 2 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Paired upgrade verification failed");
  process.exitCode = 2;
}
