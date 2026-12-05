import { describe, expect, it } from "vitest";
import { POST } from "../app/api/scans/route";
import { MAX_LOCKFILE_BYTES } from "../src/core/upload-scan";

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

  it("returns a clear 400 response for malformed uploaded JSON", async () => {
    const response = await POST(new Request("http://localhost:3000/api/scans", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-input-file": "package-lock.json",
        "x-project-name": "malformed-upload",
      },
      body: "{",
    }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringMatching(/valid JSON/i) });
  });

  it("rejects oversized chunked uploads even when content-length is absent", async () => {
    let chunksRead = 0;
    let canceled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (chunksRead === 0) controller.enqueue(new Uint8Array(MAX_LOCKFILE_BYTES));
        else if (chunksRead === 1) controller.enqueue(new Uint8Array(1));
        else controller.close();
        chunksRead += 1;
      },
      cancel() { canceled = true; },
    });
    const requestInit: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-input-file": "package-lock.json",
        "x-project-name": "oversized-upload",
      },
      body,
      duplex: "half",
    };
    const request = new Request("http://localhost:3000/api/scans", requestInit);

    const response = await POST(request);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringMatching(/8 MiB/i) });
    expect(chunksRead).toBe(2);
    expect(canceled).toBe(true);
  });
});
