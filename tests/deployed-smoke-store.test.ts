import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { compareDeployments } from "../src/core/deployed-smoke.ts";
import { loadDeploymentReport, saveDeploymentReport } from "../src/core/deployed-smoke-store.ts";

it("round-trips both outcomes and rejects invalid saved evidence", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "kavach-deployment-"));
  try {
    const file = path.join(dir, "report.json");
    const report = await compareDeployments("https://before.example/", "https://after.example/", "ready",
      async () => new Response("ready"));
    expect(await loadDeploymentReport(file)).toBeNull();
    await saveDeploymentReport(report, file);
    expect(await loadDeploymentReport(file)).toEqual(report);
    await writeFile(file, JSON.stringify({ ...report, after: null }));
    expect(await loadDeploymentReport(file)).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
