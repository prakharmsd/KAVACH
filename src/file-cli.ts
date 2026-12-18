import path from "node:path";
import { open } from "node:fs/promises";
import { MAX_LOCKFILE_BYTES, scanBunBinaryLock, scanDependencyFileText } from "./core/upload-scan.ts";
import { saveScanRecord } from "./core/scan-history.ts";

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length) throw new Error("Usage: npm run scan:file -- <dependency-file>");
const handle = await open(file, "r");
try {
  const info = await handle.stat();
  if (!info.isFile() || info.size > MAX_LOCKFILE_BYTES) throw new Error("Choose a regular dependency file of up to 8 MiB");
  const name = path.basename(file);
  const target = path.basename(path.dirname(path.resolve(file)));
  const report = name === "bun.lockb" ? await scanBunBinaryLock(await handle.readFile(), target)
    : await scanDependencyFileText(name, await handle.readFile("utf8"), target);
  const saved = await saveScanRecord(report, name);
  console.log(report.status, report.ecosystem, report.packagesScanned, "package versions checked", saved.id);
  if (report.status === "incomplete") { console.error(report.error ?? report.providerErrors?.join(" ")); process.exitCode = 1; }
} finally { await handle.close(); }
