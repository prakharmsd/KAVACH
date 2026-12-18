import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("opens a saved scan, ranks upgrades, shows a regression and exports evidence", async ({ page }) => {
  test.setTimeout(60_000);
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
    await page.route("**/api/project-trials", route => {
      const request = route.request().postDataJSON();
      if (request?.action === "ci-status" && request.runId === passing.id) {
        return route.fulfill({ json: files.get(`.${passing.id}.1.ci-status.json`) });
      }
      return route.abort();
    });
    await page.goto("/guide");
    await page.getByRole("link", { name: "Which file should I scan?" }).click();
    await expect(page.locator("#files").getByRole("row", { name: /^npm / })).toContainText("package-lock.json");
    await expect(page.locator("#files")).toContainText("package.json lists requested dependencies");
    await page.getByRole("link", { name: "Choose a scan file" }).click();
    await expect(page.getByRole("heading", { name: "Scan a file or project folder" })).toBeVisible();
    await page.getByRole("button", { name: "Project folder", exact: true }).click();
    await expect(page.getByRole("button", { name: "Project folder", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Dependency file", exact: true }).click();
    const lockfile = page.locator('input[name="lockfile"]');
    await lockfile.setInputFiles("fixtures/vulnerable-demo-app/package-lock.json");
    expect(await lockfile.evaluate(input => input.files[0]?.name)).toBe("package-lock.json");
    await page.goBack();
    await page.getByRole("row").filter({ hasText: "Ready for review" }).getByRole("link", { name: "Simple", exact: true }).click();
    await expect(page.locator("#verdict")).toContainText("Check advisory clearance separately");
    await page.getByRole("link", { name: "See a recorded verdict" }).click();
    await page.getByRole("link", { name: /minimatch 3\.1\.5/ }).click();
    await page.getByRole("link", { name: "Reveal check and verdict" }).click();
    await expect(page.locator("#verdict")).toContainText("Ready for review");

    await page.goto("/guide");
    await page.getByRole("link", { name: "Save the evidence" }).click();
    await expect(page.locator("#history")).toContainText("Open the saved trial");
    await page.getByRole("link", { name: "Open local History" }).click();
    const project = page.locator(".history-group").filter({ has: page.getByRole("heading", { name: "Browser test fixture", exact: true }) });
    await project.getByRole("link", { name: /GitHub Actions.*1\.0\.1/ }).click();
    const checks = page.getByRole("table", { name: "Before-and-after checks · Attempt 1" });
    await expect(checks.getByRole("columnheader", { name: "Baseline" })).toBeVisible();
    await expect(checks.getByRole("columnheader", { name: "Candidate" })).toBeVisible();
    await expect(checks.getByRole("row").filter({ hasText: "Open the project list" }).last()).toContainText("Passed");
    const advisoryTable = page.getByRole("table", { name: "Advisory comparison · Attempt 1" });
    await expect(advisoryTable.getByRole("row", { name: /FIXTURE-1/ })).toContainText("Cleared");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("region", { name: "Download report" }).getByRole("link", { name: "Markdown", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.md$/);
    const markdown = await readFile(await download.path(), "utf8");
    expect(markdown).toContain("Project · Browser test fixture");
    expect(markdown).toContain("## Advisory comparison");

    await page.getByRole("link", { name: "Back to history" }).click();
    await page.getByRole("link", { name: "Recent scans" }).click();
    await page.getByRole("link", { name: "Open Browser test fixture report" }).click();
    await expect(page.getByText("Available checks for this project")).toBeVisible();
    await expect(page.getByRole("region", { name: "What this trial verified" })
      .getByRole("row", { name: /^npm test/ })).toContainText("Not run");
    await page.getByRole("link", { name: /Compare candidates/ }).click();
    await expect(page.getByText("Smallest verified upgrade · 1.0.1")).toBeVisible();
    const regression = page.getByRole("cell").filter({ hasText: "First recorded regression" });
    await expect(regression).toContainText("Open the project list");
    await expect(regression).toContainText("Before upgradePassed");
    await expect(regression).toContainText("After upgradeFailed");
  } finally {
    await Promise.all(written.map(file => rm(file, { force: true })));
  }
});

test("opens recorded evidence directly from the dashboard and downloads the sample", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try a recorded upgrade" }).click();
  await expect(page.getByText("Recorded demo", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /minimatch 11\.0\.12/ }).click();
  await page.getByRole("link", { name: "Reveal check and verdict" }).click();
  await expect(page.locator("#verdict")).toContainText("Regression detected");
  await expect(page.getByRole("img", { name: "Project list unavailable" })).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download sample report" }).click();
  const download = await downloadEvent;
  const markdown = await readFile(await download.path(), "utf8");
  expect(markdown).toContain("Recorded demo");
  expect(markdown).toContain("Regression detected");
});
