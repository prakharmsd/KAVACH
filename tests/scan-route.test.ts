import { describe, expect, it } from "vitest";
import { POST } from "../app/api/scans/route";

describe("POST /api/scans origin handling", () => {
  it("accepts the browser origin when it matches the request host", async () => {
    const response = await POST(new Request("http://localhost:3000/api/scans", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "text/plain",
      },
      body: "unused",
    }));

    expect(response.status).toBe(415);
  });

  it("rejects an origin with a different host", async () => {
    const response = await POST(new Request("http://localhost:3000/api/scans", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://attacker.example",
        "content-type": "text/plain",
      },
      body: "unused",
    }));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: "Cross-origin scan requests are not accepted",
    });
  });

  it("uses forwarded origin details behind a same-origin proxy", async () => {
    const response = await POST(new Request("http://internal:3000/api/scans", {
      method: "POST",
      headers: {
        host: "internal:3000",
        "x-forwarded-host": "kavach.example",
        "x-forwarded-proto": "https",
        origin: "https://kavach.example",
        "content-type": "text/plain",
      },
      body: "unused",
    }));

    expect(response.status).toBe(415);
  });

  it("requires plain text for the PyPI requirements upload", async () => {
    const response = await POST(new Request("http://localhost:3000/api/scans", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-input-file": "requirements.txt",
        "x-project-name": "python-service",
      },
      body: "requests==2.32.3",
    }));

    expect(response.status).toBe(415);
  });
});
