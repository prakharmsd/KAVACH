import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DashboardPage from "../app/page";
import UpgradeDemoPage from "../app/demo/upgrade/page";
import { loadLatestTrialReport } from "../src/core/report-store";
import { hasSavedDashboardResults } from "../src/core/scan-history";
import type { UpgradeTrialReport } from "../src/core/trial";

vi.mock("../src/core/report-store", () => ({ loadLatestReport: vi.fn(async () => null), loadLatestTrialReport: vi.fn() }));
vi.mock("../src/core/scan-history", () => ({ listScanHistory: vi.fn(async () => []), hasSavedDashboardResults: vi.fn(async () => false), loadStoredScan: vi.fn(async () => null) }));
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

it("offers clear all history when only a demo or CLI result remains", async () => {
  vi.mocked(hasSavedDashboardResults).mockResolvedValueOnce(true);
  const html = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("Clear all history");
  expect(html).toContain("0 SCANS");
});
