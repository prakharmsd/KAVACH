import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RegressionDemo } from "../app/regression-demo";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

const evidence = {
  name: "lodash", from: "3.10.1", to: "4.17.21", recordedAt: "2026-12-09T10:30:00.000Z", checks: [],
  verdict: { tone: "regression", title: "Regression detected", reason: "The fixture's tests failed after the upgrade." },
};

it("rereads the fixture report and displays its recorded time on each render", async () => {
  vi.mocked(readFile)
    .mockResolvedValueOnce(JSON.stringify(evidence))
    .mockResolvedValueOnce(JSON.stringify({ ...evidence, recordedAt: "2026-12-09T11:45:00.000Z" }));

  const first = renderToStaticMarkup(await RegressionDemo());
  const reloaded = renderToStaticMarkup(await RegressionDemo());

  expect(first).toContain("2026-12-09 10:30:00 UTC");
  expect(reloaded).toContain("2026-12-09 11:45:00 UTC");
  expect(reloaded).not.toContain("10:30:00 UTC");
});

it("keeps older fixture reports readable when their timestamp is missing", async () => {
  vi.mocked(readFile).mockResolvedValueOnce(JSON.stringify({ ...evidence, recordedAt: undefined }));
  const markup = renderToStaticMarkup(await RegressionDemo());
  expect(markup).toContain("Regression detected");
  expect(markup).not.toContain("<time");
});
