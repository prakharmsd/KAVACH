const assert = require("node:assert/strict");
const { once } = require("node:events");
const { writeFile } = require("node:fs/promises");
const { test } = require("node:test");
const { createWorkspace } = require("./dist/workspace.cjs");

test("a signed-in user can open the active project list", async () => {
  const server = createWorkspace();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const signedOut = await fetch(`${base}/projects`, { redirect: "manual" });
    assert.equal(signedOut.status, 303, "The signed-out flow should redirect to the demo sign-in page.");
    assert.equal(signedOut.headers.get("location"), "/");
    await signedOut.text();

    const signIn = await fetch(`${base}/session`, { method: "POST", redirect: "manual" });
    assert.equal(signIn.status, 303, "Demo sign-in should succeed.");
    assert.equal(signIn.headers.get("location"), "/projects");
    const session = signIn.headers.get("set-cookie");
    assert.ok(session, "Demo sign-in should create a session.");
    await signIn.text();

    const list = await fetch(`${base}/projects`, { headers: { Cookie: session.split(";", 1)[0] } });
    const page = await list.text();
    if (process.env.KAVACH_CAPTURE_PROJECT_LIST) {
      await writeFile(process.env.KAVACH_CAPTURE_PROJECT_LIST, page, { flag: "wx" });
    }
    assert.equal(list.status, 200, `Signed-in project list returned HTTP ${list.status}.`);
    assert.match(page, /<h1>Active projects<\/h1>/);
    assert.match(page, /<li>Roadmap<\/li>/);
    assert.match(page, /<li>Site survey<\/li>/);
    assert.doesNotMatch(page, /Archived pilot/);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
