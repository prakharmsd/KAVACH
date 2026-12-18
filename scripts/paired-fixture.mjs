import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { promisify } from "node:util";

const run = promisify(execFile);
const manager = process.argv[2];
if (process.argv.length !== 3 || !["bun", "python"].includes(manager)) {
  throw new Error("Usage: npm run demo:paired -- bun|python");
}

const bun = manager === "bun";
const executable = bun ? "bun" : "python";
const name = bun ? "is-number" : "attrs";
const versions = bun ? ["6.0.0", "7.0.0"] : ["24.3.0", "25.1.0"];
const lockName = bun ? "bun.lock" : "pylock.toml";
const marker = "Paired fixture passed";
const parent = await realpath(os.tmpdir());
const scratch = await mkdtemp(path.join(parent, "kavach-paired-"));
const children = [];
const options = { windowsHide: true, timeout: 90_000, maxBuffer: 2 * 1024 * 1024 };
let evidence;

async function start(directory, version) {
  let entry;
  if (bun) {
    await writeFile(path.join(directory, "package.json"), JSON.stringify({ private: true, dependencies: { [name]: version } }));
    await run(executable, ["install", "--ignore-scripts"], { ...options, cwd: directory });
    entry = "fixture.mjs";
    await writeFile(path.join(directory, entry), `
import isNumber from "is-number";
import manifest from "is-number/package.json";
if (manifest.version !== ${JSON.stringify(version)} || !isNumber("42")) throw Error("Fixture check failed");
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response(${JSON.stringify(marker)}) });
console.log(server.port);
`);
  } else {
    await run(executable, ["-m", "pip", "install", "--disable-pip-version-check", "--only-binary=:all:", "--no-deps",
      "--target", "packages", "--report", "install.json", `${name}==${version}`], { ...options, cwd: directory });
    const { install: [installed] } = JSON.parse(await readFile(path.join(directory, "install.json"), "utf8"));
    const { url, archive_info: { hashes } } = installed.download_info;
    if (installed.metadata.version !== version || !hashes.sha256) throw new Error("Missing Python install evidence");
    await writeFile(path.join(directory, lockName), [
      'lock-version = "1.0"', 'created-by = "kavach-paired-fixture"', "[[packages]]",
      `name = "${name}"`, `version = "${version}"`, "[[packages.wheels]]",
      `url = ${JSON.stringify(url)}`, `hashes = {sha256 = ${JSON.stringify(hashes.sha256)}}`, "",
    ].join("\n"));
    entry = "fixture.py";
    await writeFile(path.join(directory, entry), `
import sys
sys.path.insert(0, "packages")
from importlib.metadata import version
from http.server import BaseHTTPRequestHandler, HTTPServer
from attrs import define
assert version("attrs") == ${JSON.stringify(version)}
@define
class Record:
    value: int
assert Record(42).value == 42
class Route(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"${marker}")
server = HTTPServer(("127.0.0.1", 0), Route)
print(server.server_port, flush=True)
server.serve_forever()
`);
  }
  const child = spawn(executable, bun ? [entry] : ["-I", "-u", entry],
    { cwd: directory, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  children.push(child);
  const lines = readline.createInterface({ input: child.stdout });
  try {
    const port = await Promise.race([
      once(lines, "line", { signal: AbortSignal.timeout(12_000) }).then(([line]) => Number(line)),
      once(child, "exit", { signal: AbortSignal.timeout(12_000) }).then(() => 0),
    ]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Fixture server failed to start");
    return `http://127.0.0.1:${port}/health`;
  } finally {
    lines.close();
  }
}

try {
  const directories = versions.map(version => path.join(scratch, version));
  const urls = [];
  for (const [index, directory] of directories.entries()) {
    await mkdir(directory);
    urls.push(await start(directory, versions[index]));
  }
  try {
    const { stdout } = await run(process.execPath, ["--experimental-strip-types", "src/paired-upgrade-cli.ts",
      ...directories.map(directory => path.join(directory, lockName)), name, versions[1], ...urls, marker], options);
    evidence = stdout;
  } catch (error) {
    if (error.stdout) process.stdout.write(error.stdout);
    throw new Error(error.stderr?.trim() || "Paired verification did not pass", { cause: error });
  }
} finally {
  await Promise.all(children.map(async child => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, "exit");
      child.kill();
      await stopped;
    }
  }));
  if (path.dirname(scratch) === parent) await rm(scratch, { recursive: true, force: true });
}
process.stdout.write(evidence);
