import { expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { POST } from "../app/api/project-trials/route";
import { savedDashboardTrial, savedLocalVerification } from "../src/core/dashboard-trial";
import { saveScanRecord } from "../src/core/scan-history";
import { loadCiProjectSettings } from "../src/core/ci-upgrade-store";
import { buildIncompleteReport } from "../src/core/report";
import { renderToStaticMarkup } from "react-dom/server";
import { CompatibilityPanel } from "../app/compatibility-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

it("restores CI settings across equivalent scans without borrowing them for a different lockfile", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-ci-settings-"));
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(directory);
  try {
    const report = buildIncompleteReport("frontend", 1, "offline", new Date().toISOString());
    const first = await saveScanRecord(report, "package-lock.json", undefined, "a".repeat(64));
    const second = await saveScanRecord(report, "package-lock.json", undefined, "a".repeat(64));
    await writeFile(path.join(directory, "reports", "scans", first.id + ".ci.json"), JSON.stringify({
      id: 123, repo: "owner/frontend", ref: "main", project: "frontend", page: "/", ready: "h1", click: "", expected: "",
      name: "vite", to: "6.4.4", recordedAt: 123, previous: [],
    }));
    expect(await loadCiProjectSettings(second.lockDigest!, second.id)).toEqual({
      repo: "owner/frontend", ref: "main", project: "frontend", page: "/", ready: "h1", click: "", expected: "",
    });
    expect(await loadCiProjectSettings("b".repeat(64), second.id)).toBeNull();
  } finally {
    cwd.mockRestore();
    await rm(directory, { recursive: true, force: true });
  }
});

it("keeps previously recorded local results visible and rejects new manual submissions", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "kavach-local-check-"));
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(folder);
  try {
    const scan = await saveScanRecord(buildIncompleteReport("frontend", 1, "offline", new Date().toISOString()), "package-lock.json");
    const evidence = { name:"vite", to:"6.4.4", script:"build", before:"passed", after:"failed" };
    await writeFile(path.join(folder, "reports", "scans", scan.id + ".local.json"), JSON.stringify(evidence));
    const body = JSON.stringify({ ...evidence, action:"record-local", scanId:scan.id });
    const response = await POST(new Request("http://localhost/api/project-trials", { method:"POST", body,
      headers:{ origin:"http://localhost", host:"localhost", "content-type":"application/json", "content-length":String(Buffer.byteLength(body)) } }));
    expect(response.status).toBe(400);
    expect(await savedLocalVerification(scan.id)).toMatchObject({name:"vite", to:"6.4.4", script:"build", before:"passed", after:"failed"});
    expect(await savedDashboardTrial(scan.id)).toBeNull();
    const html = renderToStaticMarkup(await CompatibilityPanel({ fixture:null, scan:{
      id:scan.id, fileName:"package-lock.json", project:"frontend", ecosystem:"npm",
    } }));
    expect(html).toContain('id="local-verification-results"');
    expect(html).toContain("User-reported build results");
    expect(html).toMatch(/Before upgrade<\/dt><dd data-outcome="passed">Passed/);
    expect(html).toMatch(/After upgrade<\/dt><dd data-outcome="failed">Failed/);
  } finally {
    cwd.mockRestore();
    await rm(folder, { recursive:true, force:true });
  }
});

it("detects a build-only project after matching the saved lockfile", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "kavach-build-"));
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(folder);
  try {
    await writeFile(path.join(folder, "package-lock.json"), "{}");
    await writeFile(path.join(folder, "package.json"), JSON.stringify({ scripts: { build: "vite build" } }));
    const scan = await saveScanRecord(buildIncompleteReport("frontend", 1, "offline", new Date().toISOString()),
      "package-lock.json", undefined, createHash("sha256").update("{}").digest("hex"));
    const body = JSON.stringify({ action: "inspect", folder, scanId: scan.id });
    const response = await POST(new Request("http://localhost/api/project-trials", { method: "POST", body,
      headers: { origin: "http://localhost", host: "localhost", "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ checks: ["build"] });
  } finally {
    cwd.mockRestore();
    await rm(folder, { recursive: true, force: true });
  }
});

it("requires consent and returns the CLI's lockfile mismatch evidence to the originating scan", async () => {
  const folder = path.resolve("fixtures/vulnerable-demo-app");
  const temp = await mkdtemp(path.join(os.tmpdir(), "kavach-dashboard-"));
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(temp);
  try {
    const scan = await saveScanRecord(buildIncompleteReport("fixture", 1, "offline", new Date().toISOString()),
      "package-lock.json", undefined, "0".repeat(64));
    const post = (approved: boolean) => {
      const body = JSON.stringify({ approved, folder, scanId: scan.id, name: "lodash", to: "4.17.21" });
      return POST(new Request("http://localhost/api/project-trials", { method: "POST", body,
        headers: { origin: "http://localhost", host: "localhost", "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) } }));
    };
    expect((await post(false)).status).toBe(400);
    expect((await post(true)).status).toBe(200);
    const saved = await savedDashboardTrial(scan.id);
    expect(saved?.report.error).toContain("differs from the saved scan");
    expect(saved?.report.testChecks.passed).toBe(0);
    expect((await post(true)).status).toBe(200);
    const retried = await savedDashboardTrial(scan.id);
    expect(retried?.id).not.toBe(saved?.id);
    expect(retried?.previous.map(trial => trial.id)).toEqual([saved?.id]);
  } finally {
    cwd.mockRestore();
    await rm(temp, { recursive: true, force: true });
  }
});
