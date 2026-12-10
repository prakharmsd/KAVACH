import { readFile } from "node:fs/promises";
import path from "node:path";

export async function historyCutoff(reportsDirectory: string): Promise<number> {
  try {
    const file = path.join(reportsDirectory, "local-history-cutoff.json");
    const value: unknown = JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8"));
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
}
