import { describe, expect, it, vi } from "vitest";
import { scanNpmLockText } from "../src/core/upload-scan";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

const lockText = JSON.stringify({
  name: "user-app",
  lockfileVersion: 3,
  packages: {
    "": { name: "user-app", version: "1.0.0" },
    "node_modules/demo-package": { version: "1.2.3" },
  },
});

describe("scanNpmLockText", () => {
  it("scans a user-selected lockfile without requiring a project directory", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));

    const report = await scanNpmLockText(lockText, "inventory-service", { fetcher });

    expect(report).toMatchObject({
      status: "clean",
      target: { name: "inventory-service" },
      packagesScanned: 1,
    });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "demo-package", ecosystem: "npm" }, version: "1.2.3" }],
    });
  });

  it("rejects malformed JSON and unsupported lockfiles before contacting OSV", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(scanNpmLockText("{", "bad-app", { fetcher })).rejects.toThrow(/valid JSON/);
    await expect(scanNpmLockText(JSON.stringify({ lockfileVersion: 1, packages: {} }), "old-app", { fetcher }))
      .rejects.toThrow(/lockfileVersion 2 or 3/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("enforces byte and package-count limits", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(scanNpmLockText(lockText, "large-app", { fetcher, maxBytes: 8 })).rejects.toThrow(/maximum size/);
    await expect(scanNpmLockText(lockText, "many-packages", { fetcher, maxPackages: 0 })).rejects.toThrow(/package limit/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns incomplete rather than clean when OSV is unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("network timeout"));

    const report = await scanNpmLockText(lockText, "offline-app", { fetcher });

    expect(report).toMatchObject({ status: "incomplete", target: { name: "offline-app" }, packagesScanned: 1 });
    expect(report.error).toBe("network timeout");
  });
});
