import { describe, expect, it, vi } from "vitest";
import { parsePythonRequirements } from "../src/core/python-requirements";
import { scanPythonRequirementsText } from "../src/core/python-scan";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

describe("exactly pinned Python requirements", () => {
  it("parses comments, extras, normalized names, and hashes as PyPI coordinates", () => {
    expect(parsePythonRequirements([
      "# produced by pip freeze",
      "Requests[security]==2.32.3 --hash=sha256:abcd",
      "my_lib==1.2.0",
    ].join("\n"))).toEqual([
      { ecosystem: "PyPI", name: "requests", version: "2.32.3", path: "requirements.txt:2" },
      { ecosystem: "PyPI", name: "my-lib", version: "1.2.0", path: "requirements.txt:3" },
    ]);
  });

  it("rejects ranges, markers, editable installs, and remote references instead of guessing", () => {
    for (const line of ["requests>=2.0", "requests==2.0; python_version<'3.12'", "-e .", "demo @ https://example.test/demo.whl", "foo..bar==1.2"] ) {
      expect(() => parsePythonRequirements(line)).toThrow(/line 1.*exactly pinned/);
    }
  });

  it("uses OSV and does not send PyPI coordinates to npm fallback", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ results: [{}] }));
    const report = await scanPythonRequirementsText("requests==2.32.3", "python-app", { fetcher });

    expect(report).toMatchObject({ status: "clean", packagesScanned: 1, target: { name: "python-app" } });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "requests", ecosystem: "PyPI" }, version: "2.32.3" }],
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("preserves incomplete status when OSV is offline and there is no PyPI cache", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    const report = await scanPythonRequirementsText("requests==2.32.3", "python-app", {
      fetcher,
      cacheFilePath: "",
    });
    expect(report.status).toBe("incomplete");
    expect(report.error).toContain("offline");
  });

  it("scans a project requirements file without executing project scripts", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-pypi-scan-"));
    try {
      await writeFile(path.join(directory, "requirements.txt"), "requests==2.32.3\n", "utf8");
      await writeFile(path.join(directory, "setup.py"), "raise RuntimeError('must not execute')\n", "utf8");
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
      const { scanPythonProject } = await import("../src/core/python-scan");
      const report = await scanPythonProject(directory, { fetcher, cacheFilePath: path.join(directory, "cache.json") });
      expect(report).toMatchObject({ status: "clean", packagesScanned: 1, target: { name: path.basename(directory) } });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});
