import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { buildIncompleteReport } from "../src/core/report";
import { saveScanRecord } from "../src/core/scan-history";
import { clearHistoryGroup, clearLocalHistory, deleteHistoryReport, listLocalHistory, loadHistoryReport } from "../src/core/local-history";
import { historyDownload } from "../src/core/history-download";
import { importGitLabTrial } from "../src/core/gitlab-import";

it("keeps imported GitLab provenance visible and rejects unsafe links", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "kavach-gitlab-history-"));
  try {
    const input = {
      job: "http://127.0.0.1:18929/root/test/-/jobs/1",
      report: JSON.stringify({ project: "test", name: "tool", from: "1", to: "2", status: "project-tests-passed",
        checks: [{ name: "baseline npm test", exit: 0, diagnostic: "" }, { name: "upgrade npm test", exit: 0, diagnostic: "" }] }),
      diff: "diff --git a/package.json b/package.json\n",
    };
    await expect(importGitLabTrial({ ...input, job: "javascript:alert(1)" }, dir)).rejects.toThrow(/GitLab job URL/);
    const key = await importGitLabTrial(input, dir);
    const report = await loadHistoryReport(key, dir);
    expect(report).toMatchObject({ kind: "GitLab", links: [{ url: input.job }], checks: [{ result: "Passed" }, { result: "Passed" }] });
    expect(report?.summary).toContain("Job URL supplied at import");
    expect(await importGitLabTrial(input, dir)).toBe(key);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("groups all project scans and local trial checks, with examples separate", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "kavach-local-history-"));
  try {
    const scan = await saveScanRecord(buildIncompleteReport("catalog", 1, "OSV unavailable"), "go.sum", dir);
    const id = "3c9111ad-833a-44cb-8dc8-d86ac8cc62ea";
    await mkdir(path.join(dir, "project-trials", id), { recursive: true });
    await writeFile(path.join(dir, "project-trials", id, "report.json"), JSON.stringify({
      project: "catalog", name: "tool", from: "1.0.0", to: "2.0.0", status: "incomplete", error: "",
      checks: [{ name: "baseline npm test", exit: 0, diagnostic: "Passed" }, { name: "upgrade npm test", exit: 1, diagnostic: "Failed" }],
    }));
    await writeFile(path.join(dir, "regression-demo.json"), JSON.stringify({ name: "lodash", from: "3", to: "4",
      verdict: { title: "Regression detected" }, checks: [], recordedAt: "2026-12-09T10:00:00Z" }));

    const groups = await listLocalHistory(dir);
    expect(groups.find(group => group.label === "catalog")?.entries.map(entry => entry.key)).toEqual(expect.arrayContaining([`scan.${scan.id}`, `trial.${id}`]));
    expect(groups.find(group => group.examples)?.entries.map(entry => entry.key)).toEqual(["demo.regression"]);
    const report = await loadHistoryReport(`trial.${id}`, dir);
    expect(report?.checks.map(check => check.result)).toEqual(["Passed", "Failed"]);
    expect(await loadHistoryReport("trial.../private", dir)).toBeNull();
    expect(await deleteHistoryReport(`trial.${id}`, dir)).toBe(true);
    expect(await loadHistoryReport(`trial.${id}`, dir)).toBeNull();
    expect(await loadHistoryReport(`scan.${scan.id}`, dir)).not.toBeNull();
    expect(await clearHistoryGroup("project:catalog", dir)).toBe(true);
    expect((await listLocalHistory(dir)).map(group => group.key)).toEqual(["demos"]);
    await clearLocalHistory(dir);
    expect(await listLocalHistory(dir)).toEqual([]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("exports a saved scan to four real file formats", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "kavach-history-export-"));
  try {
    const scan = await saveScanRecord(buildIncompleteReport("billing", 3, "OSV unavailable"), "Pipfile.lock", dir);
    const report = await loadHistoryReport(`scan.${scan.id}`, dir);
    expect(report).not.toBeNull();
    const [pdf, word, md, json] = await Promise.all((["pdf", "docx", "md", "json"] as const).map(format => historyDownload(report!, format)));
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe("%PDF-");
    expect(Buffer.from(word.body).subarray(0, 2).toString()).toBe("PK");
    expect(md.body).toContain("OSV unavailable");
    expect(JSON.parse(String(json.body)).scan.report.target.name).toBe("billing");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("retains saved GitHub attempt checks and excludes trial results from before a prior clear", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "kavach-history-attempt-"));
  try {
    const scan = await saveScanRecord(buildIncompleteReport("catalog", 1, "OSV unavailable"), "package-lock.json", dir);
    const scans = path.join(dir, "scans");
    await writeFile(path.join(scans, `${scan.id}.ci.json`), JSON.stringify({ id: 42, repo: "owner/repo", name: "demo-lib", to: "2.0.0", page: "/", recordedAt: Date.now(), previous: [] }));
    for (const attempt of [1, 2]) await writeFile(path.join(scans, `${scan.id}.42.${attempt}.ci-status.json`), JSON.stringify({
      status: "completed", conclusion: "failure", runAttempt: attempt,
      checks: [{ phase: "upgrade", check: "Install dependencies", result: "failure" }],
    }));
    const trial = "1b19b040-49d0-498b-8bea-c278a8918e50";
    const parent = path.join(dir, "project-trials", trial);
    await mkdir(parent, { recursive: true });
    const legacyFile = path.join(parent, "report.json");
    await writeFile(legacyFile, JSON.stringify({ project: "old", name: "demo-lib", to: "2.0.0", status: "incomplete", checks: [] }));
    const old = new Date("2026-01-01T00:00:00Z");
    await utimes(legacyFile, old, old);
    await writeFile(path.join(dir, "local-history-cutoff.json"), JSON.stringify(Date.now()));
    const ci = await loadHistoryReport(`ci.${scan.id}.42`, dir);
    expect(ci?.checks.map(check => check.name)).toEqual(["Attempt 2 · upgrade · Install dependencies", "Attempt 1 · upgrade · Install dependencies"]);
    expect(ci?.links?.map(link => link.url)).toContain("https://github.com/owner/repo/actions/runs/42/attempts/2");
    expect(await loadHistoryReport(`trial.${trial}`, dir)).toBeNull();
    expect(await deleteHistoryReport(`ci.${scan.id}.42`, dir)).toBe(true);
    expect(await loadHistoryReport(`ci.${scan.id}.42`, dir)).toBeNull();
    expect(await loadHistoryReport(`scan.${scan.id}`, dir)).not.toBeNull();
  } finally { await rm(dir, { recursive: true, force: true }); }
});
