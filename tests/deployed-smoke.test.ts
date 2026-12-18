import { expect, it, vi } from "vitest";
import { compareDeployments } from "../src/core/deployed-smoke.ts";

it("detects an error marker even when the expected marker and HTTP 200 are present", async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response("Active projects"))
    .mockResolvedValueOnce(new Response("Active projects — Unable to load"));
  const report = await compareDeployments("https://before.example/", "https://after.example/", "Active projects", request, "Unable to load");
  expect(report.verdict).toBe("regression");
  expect(report.after.reason).toBe("Unexpected text found.");
});

it("compares the same response marker before and after an upgrade", async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response("Service ready"))
    .mockResolvedValueOnce(new Response("Service starting"));
  const result = await compareDeployments("https://before.example/health", "https://after.example/health", "Service ready", request);
  expect(result.verdict).toBe("regression");
  expect(result.before).toMatchObject({ outcome: "passed", status: 200 });
  expect(result.after).toMatchObject({ outcome: "failed", status: 200 });
  expect(request.mock.calls[0]?.[1]).toMatchObject({ method: "GET", redirect: "manual" });
});

it("rejects mismatched routes and credentials before any request", async () => {
  const request = vi.fn<typeof fetch>();
  await expect(compareDeployments("https://before.example/health", "https://after.example/", "ok", request)).rejects.toThrow();
  await expect(compareDeployments("https://user:pass@before.example/", "https://after.example/", "ok", request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it("treats an unavailable baseline or network error as inconclusive", async () => {
  const request = vi.fn<typeof fetch>()
    .mockRejectedValueOnce(new Error("Connection refused"))
    .mockResolvedValueOnce(new Response("ok"));
  const result = await compareDeployments("http://127.0.0.1:5000/", "http://127.0.0.1:5001/", "ok", request);
  expect(result.verdict).toBe("inconclusive");
  expect(result.before.outcome).toBe("unavailable");
});
