import { randomUUID } from "node:crypto";
import { mkdir, open, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { compareDeployments } from "./deployed-smoke.ts";

type Report = Awaited<ReturnType<typeof compareDeployments>>;
const reportPath = () => path.resolve("reports", "deployment-smoke.json");

export async function saveDeploymentReport(report: Report, file = reportPath()): Promise<void> {
  const temporary = file + "." + randomUUID();
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

function isCheck(value: unknown): value is Report["before"] {
  if (!value || typeof value !== "object") return false;
  const check = value as Partial<Report["before"]>;
  return typeof check.url === "string" && typeof check.reason === "string" &&
    (check.outcome === "passed" || check.outcome === "failed" || check.outcome === "unavailable") &&
    (check.status === undefined || (Number.isInteger(check.status) && check.status >= 100 && check.status <= 599));
}

export async function loadDeploymentReport(file = reportPath()): Promise<Report | null> {
  try {
    const handle = await open(/*turbopackIgnore: true*/ file, "r");
    try {
      const buffer = Buffer.alloc(16 * 1024 + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (bytesRead === buffer.length) return null;
      const report = JSON.parse(buffer.toString("utf8", 0, bytesRead)) as Report;
      if (report?.schemaVersion !== 1 || !Number.isFinite(Date.parse(report.generatedAt)) ||
        typeof report.expectedText !== "string" || (report.forbiddenText !== undefined && typeof report.forbiddenText !== "string") ||
        !isCheck(report.before) || !isCheck(report.after) ||
        !["passed", "regression", "inconclusive"].includes(report.verdict)) return null;
      return report;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
