import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { historyCutoff } from "./history-cutoff.ts";

export const minimumOutcomes = 3;

export function observedPercent(intact: number, count: number) {
  return count >= minimumOutcomes ? Math.round(100 * intact / count) : null;
}

export function estimateCompatibility(outcomes: boolean[]) {
  const count = outcomes.length;
  const intact = outcomes.filter(Boolean).length;
  return { count, intact, percent: observedPercent(intact, count) };
}
export async function historicalEstimate(root: string, cohort: string, target: string) {
  const outcomes = new Map<string,boolean>();
  const cutoff = await historyCutoff(path.dirname(root));
  for (const item of await readdir(root,{withFileTypes:true})) {
    if (!item.isDirectory()) continue;
    try {
      if (cutoff && (await stat(path.join(root, item.name, "report.json"))).mtimeMs <= cutoff) continue;
      const record = JSON.parse(await readFile(path.join(root,item.name,"outcome.json"),"utf8"));
      if (record.cohort === cohort && record.target !== target && typeof record.intact === "boolean") {
        // A recorded regression takes precedence across repeat trials of the same upgrade.
        outcomes.set(record.target,(outcomes.get(record.target) ?? true) && record.intact);
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  return estimateCompatibility([...outcomes.values()]);
}
