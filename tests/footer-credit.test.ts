import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DashboardPage from "../app/page";

vi.mock("../src/core/report-store", () => ({ loadLatestReport: async () => null }));
vi.mock("../src/core/scan-history", () => ({ loadStoredScan: async () => null }));
vi.mock("../src/core/advisory-cache", () => ({ advisoryCacheStatus: async () => ({ ecosystems: {} }) }));
vi.mock("../app/compatibility-panel", () => ({ CompatibilityPanel: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

it("renders the original credit and profiles in the official dashboard footer", async () => {
  const page = renderToStaticMarkup(await DashboardPage({ searchParams: Promise.resolve({}) }));
  const footer = page.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1];
  expect(footer).toMatch(/Made by\s*<strong>prakharmsd<\/strong>/);
  expect(footer).toContain('href="https://github.com/prakharmsd"');
  expect(footer).toContain('href="https://www.linkedin.com/in/kumar-prakhar-391856202/"');
});
