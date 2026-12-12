import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("opens a saved scan, ranks upgrades, shows a regression and exports evidence", async ({ page }) => {
  const id = randomUUID();
  const dir = path.resolve("reports", "scans");
  const recordedAt = Date.parse("2026-01-01T00:00:00Z");
  const commit = "a".repeat(40);
  const context = { repo: "example/kavach-fixture", ref: "main", project: ".", name: "demo-lib",
    page: "/", ready: "main", click: "", expected: "", checkTitle: "Open the project list", recordedAt };
  const passing = { ...context, id: 8001, to: "1.0.1" };
  const failing = { ...context, id: 8002, to: "2.0.0" };
  const files = new Map([
    [".json", { id, fileName: "package-lock.json", lockDigest: "b".repeat(64), directPackages: ["demo-lib"],
      report: { schemaVersion: 1, generatedAt: new Date(recordedAt).toISOString(), status: "clean", ecosystem: "npm",
        target: { name: "Browser test fixture" }, findings: [], packagesScanned: 1, vulnerablePackages: 0, dataSource: "Fixture" } }],
    [".ci.json", { ...passing, previous: [failing] }],
  ]);
  for (const run of [passing, failing]) {
    const regression = run === failing;
    const names = ["Verify scanned lockfile", "Install dependencies", "Build frontend", "Browser smoke check", "Confirm browser check outcome"];
    const prefix = `.${run.id}.1`;
    files.set(prefix + ".ci-status.json", { status: "completed", conclusion: regression ? "failure" : "success", runAttempt: 1, commit,
      checks: ["baseline", "upgrade"].flatMap(phase => names.map(check => ({
        phase, check, result: regression && phase === "upgrade" && check === names.at(-1) ? "failure" : "success",
      }))) });
    files.set(prefix + ".advisories.json", { status: "complete", source: "Fixture", runId: run.id, attempt: 1, commit, from: "1.0.0",
      to: run.to, hasDiff: true, cleared: [{ name: "demo-lib", id: "FIXTURE-1", before: ["1.0.0"], after: [] }], remaining: [], introduced: [] });
    files.set(prefix + ".dependency-diff.txt", `~ demo-lib 1.0.0 → ${run.to}\n`);
  }

  await mkdir(dir, { recursive: true });
  const written = [];
  try {
    for (const [suffix, value] of files) {
      const file = path.join(dir, id + suffix);
      await writeFile(file, typeof value === "string" ? value : JSON.stringify(value), { flag: "wx" });
      written.push(file);
    }
    await page.route("**/api/advisories/**", route => route.abort());
    await page.route("**/api/project-trials", route => route.abort());
    await page.goto("/history?view=recent");
    await page.getByRole("link", { name: "Open Browser test fixture report" }).click();
    await page.getByRole("link", { name: /Compare candidates/ }).click();
    await expect(page.getByText("Smallest verified upgrade · 1.0.1")).toBeVisible();
    const regression = page.getByRole("cell").filter({ hasText: "First recorded regression" });
    await expect(regression).toContainText("Open the project list");
    await expect(regression).toContainText("Before upgradePassed");
    await expect(regression).toContainText("After upgradeFailed");
    await page.locator(`a[href="/history/ci.${id}.${passing.id}"]`).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Markdown", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.md$/);
    const markdown = await readFile(await download.path(), "utf8");
    expect(markdown).toContain("Project · Browser test fixture");
    expect(markdown).toContain("## Advisory comparison");
  } finally {
    await Promise.all(written.map(file => rm(file, { force: true })));
  }
});
