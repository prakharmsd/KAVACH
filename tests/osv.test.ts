import { describe, expect, it, vi } from "vitest";
import { scanOsvPackages } from "../src/core/osv";
import type { NpmLockedPackage } from "../src/core/npm-lock";

const packageRecord: NpmLockedPackage = {
  name: "demo-package",
  version: "1.2.3",
  path: "node_modules/demo-package",
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("scanOsvPackages", () => {
  it("hydrates advisory details for matching package versions", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ results: [{ vulns: [{ id: "GHSA-demo" }] }] }))
      .mockResolvedValueOnce(
        jsonResponse({ id: "GHSA-demo", summary: "Demo issue", aliases: ["CVE-2026-1234"] }),
      );

    const result = await scanOsvPackages([packageRecord], { fetcher });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "demo-package", ecosystem: "npm" }, version: "1.2.3" }],
    });
    expect(result[0].vulnerabilities[0]).toMatchObject({
      id: "GHSA-demo",
      summary: "Demo issue",
    });
  });

  it("preserves a clean result when OSV reports no vulnerabilities", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
    const result = await scanOsvPackages([packageRecord], { fetcher });

    expect(result).toEqual([{ package: packageRecord, vulnerabilities: [] }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("queries each explicitly supported package ecosystem", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
    await scanOsvPackages([{ ...packageRecord, ecosystem: "PyPI" }], { fetcher });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "demo-package", ecosystem: "PyPI" }, version: "1.2.3" }],
    });
  });

  it("follows per-query pagination before hydrating details", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ results: [{ vulns: [{ id: "GHSA-first" }], next_page_token: "page-2" }] }),
      )
      .mockResolvedValueOnce(jsonResponse({ results: [{ vulns: [{ id: "GHSA-second" }] }] }))
      .mockResolvedValueOnce(jsonResponse({ id: "GHSA-first" }))
      .mockResolvedValueOnce(jsonResponse({ id: "GHSA-second" }));

    const result = await scanOsvPackages([packageRecord], { fetcher });

    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      queries: [
        {
          package: { name: "demo-package", ecosystem: "npm" },
          version: "1.2.3",
          page_token: "page-2",
        },
      ],
    });
    expect(result[0].vulnerabilities.map((item) => item.id)).toEqual([
      "GHSA-first",
      "GHSA-second",
    ]);
  });

  it("rejects network and API failures rather than treating them as clean", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({}, 503));
    await expect(scanOsvPackages([packageRecord], { fetcher })).rejects.toThrow(
      "OSV batch query failed with HTTP 503",
    );
  });
});
