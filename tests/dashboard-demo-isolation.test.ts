import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DashboardPage from "../app/page";
import UpgradeDemoPage from "../app/demo/upgrade/page";
import HistoryPage from "../app/history/page";
import { loadLatestTrialReport } from "../src/core/report-store";
import { listScanHistory } from "../src/core/scan-history";
import { listLocalHistory } from "../src/core/local-history";
import type { UpgradeTrialReport } from "../src/core/trial";

vi.mock("../src/core/report-store", () => ({ loadLatestReport: vi.fn(async () => null), loadLatestTrialReport: vi.fn() }));
vi.mock("../src/core/scan-history", () => ({ listScanHistory: vi.fn(async () => []), hasSavedDashboardResults: vi.fn(async () => false), loadStoredScan: vi.fn(async () => null) }));
vi.mock("../src/core/local-history", () => ({ listLocalHistory: vi.fn(async () => []) }));
vi.mock("../src/core/advisory-cache", () => ({ advisoryCacheStatus: vi.fn(async () => ({ ecosystems: {} })) }));
vi.mock("../app/compatibility-panel", () => ({
  CompatibilityPanel: ({ scan }: { scan?: unknown }) => scan ? null : "Old CLI estimate",
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const failedTrial: UpgradeTrialReport = {
  schemaVersion: 1,
  generatedAt: "2026-12-05T10:20:52.000Z",
  status: "failed",
  package: { name: "lodash", from: "4.17.20", to: "4.18.1" },
  isolation: { method: "temporary Git worktree", sourceCheckoutChanged: false },
  message: "Fixture dependency install failed before the trial",
  commands: [{ command: "npm ci --ignore-scripts", exitCode: 1, stdout: "", stderr: "Install failed", durationMs: 1 }],
  diff: "",
  prSummary: "",
};

it("links to the bundled upgrade demo without loading its failed result into the dashboard", async () => {
  vi.mocked(loadLatestTrialReport).mockResolvedValue(failedTrial);
  const html = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({}) }));
  expect(html).not.toContain(failedTrial.message);
  expect(loadLatestTrialReport).not.toHaveBeenCalled();
  expect(html).toContain('href="/demo/upgrade"');
  expect(html).toContain('href="/trials/latest"');
  expect(html).not.toContain("Old CLI estimate");
});

it("shows the old failure and timestamp on the dedicated demo page", async () => {
  vi.mocked(loadLatestTrialReport).mockResolvedValue(failedTrial);
  const html = renderToStaticMarkup(await UpgradeDemoPage());
  expect(html).toContain("Setup failed");
  expect(html).toContain("No upgrade checks ran");
  expect(html).toContain("2026-12-05 10:20:52 UTC");
  expect(html).toContain("Exit 1");
});

it("opens both history views from one dashboard entry point", async () => {
  const html = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain('href="/history"');
  expect(html).not.toContain('id="scan-history-title"');
  const history = renderToStaticMarkup(await HistoryPage({ searchParams: Promise.resolve({}) }));
  expect(history).toContain('href="/history?view=recent"');
  expect(history).toContain("All saved results");
});

it("shows quick scan controls in Recent scans and trial reports in All saved results", async () => {
  const scan = { id: "saved-scan", fileName: "go.sum", targetName: "Catalog", generatedAt: new Date().toISOString(),
    status: "clean" as const, packagesScanned: 1, vulnerablePackages: 0 };
  vi.mocked(listScanHistory).mockResolvedValueOnce([scan, { ...scan, id: "pre-restart", targetName: "Earlier scan", generatedAt: "2026-01-01T00:00:00Z" }]);
  vi.mocked(listLocalHistory).mockResolvedValueOnce([{ key: "demos", label: "Bundled demos", examples: true, entries: [{
    key: "demo.regression", project: "Bundled demos", kind: "Regression demo", title: "Saved regression fixture", status: "Regression detected",
    recordedAt: scan.generatedAt, examples: true,
  }] }]);

  const recent = renderToStaticMarkup(await HistoryPage({ searchParams: Promise.resolve({ view: "recent" }) }));
  expect(recent).toContain('href="/?scan=saved-scan#report"');
  expect(recent).toContain("Delete Catalog scan");
  expect(recent).toContain('href="/?scan=pre-restart#report"');
  expect(recent).toContain("Earlier scan");
  expect(recent).not.toContain("Saved regression fixture");

  const archive = renderToStaticMarkup(await HistoryPage({ searchParams: Promise.resolve({ q: "regression" }) }));
  expect(archive).toContain('href="/history/demo.regression"');
  expect(archive).toContain("Clear all history");
  expect(archive).toContain("Saved regression fixture");
});
