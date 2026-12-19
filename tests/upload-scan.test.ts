import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scanNpmLockText } from "../src/core/upload-scan";
import { scanDependencyFileText } from "../src/core/upload-scan";
import { dependencyFileContentType, folderCandidates } from "../src/core/folder-scan";

const temporaryDirectories: string[] = [];

it("scans exact pnpm v9 pins once per coordinate and reports skipped sources", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-pnpm-test-"));
  temporaryDirectories.push(directory);
  const file = { name: "pnpm-lock.yaml", webkitRelativePath: "app/pnpm-lock.yaml" };
  expect(folderCandidates([file])).toEqual([file]);
  expect(dependencyFileContentType(file.name)).toBe("text/plain");
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] }));
  const lock = `lockfileVersion: '9.0'
packages:
  '@scope/demo@1.2.3':
    resolution: {integrity: sha512-fixture}
  alternate@1.0.0:
    resolution: {tarball: 'https://example.test/alternate.tgz', integrity: sha512-fixture}
snapshots:
  '@scope/demo@1.2.3(peer@1.0.0)': {}
  '@scope/demo@1.2.3(peer@2.0.0)': {}
  alternate@1.0.0: {}
`;
  const options = { fetcher, cacheFilePath: path.join(directory, "cache.json") };
  const report = await scanDependencyFileText(file.name, lock, "workspace", options);
  expect(report).toMatchObject({ status: "incomplete", ecosystem: "npm", packagesScanned: 1 });
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    queries: [{ package: { name: "@scope/demo", ecosystem: "npm" }, version: "1.2.3" }],
  });
  expect((await scanDependencyFileText(file.name, "lockfileVersion: '4.0'\npackages: {}\n", "workspace", options)).status)
    .toBe("incomplete");
  expect((await scanDependencyFileText(file.name, "lockfileVersion: '9.0'\npackages: *missing\n", "workspace", options)).status)
    .toBe("incomplete");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([
  ["pnpm-lock.yaml", "npm", "lockfileVersion: 5.3\npackages:\n  /demo/1.2.3:\n    resolution: {integrity: sha512-fixture}\n"],
  ["pnpm-lock.yaml", "npm", "lockfileVersion: 5.4\npackages:\n  /demo/1.2.3:\n    resolution: {integrity: sha512-fixture}\n"],
  ["yarn.lock", "npm", '__metadata:\n  version: 8\n"demo@npm:^1":\n  version: 1.2.3\n  resolution: "demo@npm:1.2.3"\n  linkType: hard\n'],
  ["bun.lock", "npm", '{"lockfileVersion":2,"packages":{"demo":["demo@1.2.3","",{},"sha512-fixture",],},}'],
  ["poetry.lock", "PyPI", '[[package]]\nname="demo"\nversion="1.2.3"\n[metadata]\nlock-version="2.1"\n'],
  ["uv.lock", "PyPI", 'version=1\n[[package]]\nname="demo"\nversion="1.2.3"\nsource={registry="https://pypi.org/simple"}\n'],
])("scans an exact pin from %s", async (name, ecosystem, lock) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-lock-formats-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] }));
  const file = { name, webkitRelativePath: `app/${name}` };
  expect(folderCandidates([file])).toEqual([file]);
  expect(dependencyFileContentType(name)).toBe("text/plain");
  const report = await scanDependencyFileText(name, lock, "fixture", {
    fetcher, cacheFilePath: path.join(directory, "cache.json"),
  });
  expect(report).toMatchObject({ status: "clean", ecosystem, packagesScanned: 1 });
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    queries: [{ package: { name: "demo", ecosystem }, version: "1.2.3" }],
  });
});

it.each([
  ["yarn.lock", '__metadata:\n  version: 8\ndemo:\n  version: 1.2.3\n  resolution: "demo@npm:1.2.3"\n  linkType: hard\nlocal:\n  resolution: "local@file:../local"\n  linkType: hard\n'],
  ["bun.lock", '{"lockfileVersion":1,"packages":{"demo":["demo@1.2.3","",{},"sha512-fixture"],"local":["local@file:../local"]}}'],
  ["poetry.lock", '[[package]]\nname="demo"\nversion="1.2.3"\n[[package]]\nname="local"\nversion="1.0.0"\nsource={type="directory",url="../local"}\n[metadata]\nlock-version="2.1"\n'],
  ["uv.lock", 'version=1\n[[package]]\nname="demo"\nversion="1.2.3"\nsource={registry="https://pypi.org/simple"}\n[[package]]\nname="local"\nversion="1.0.0"\nsource={directory="../local"}\n'],
])("keeps mixed supported and local sources incomplete in %s", async (name, lock) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-lock-formats-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] }));
  const report = await scanDependencyFileText(name, lock, "fixture", {
    fetcher, cacheFilePath: path.join(directory, "cache.json"),
  });
  expect(report).toMatchObject({ status: "incomplete", packagesScanned: 1 });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0]?.[1]?.body)).not.toContain("local");
});

it.each(["6.0", "6.1"])("deduplicates pnpm %s peer variants", async version => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-pnpm6-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] }));
  const report = await scanDependencyFileText("pnpm-lock.yaml", `lockfileVersion: '${version}'
packages:
  /demo@1.2.3(peer@1.0.0):
    resolution: {integrity: sha512-fixture}
  /demo@1.2.3(peer@2.0.0):
    resolution: {integrity: sha512-fixture}
`, "workspace", { fetcher, cacheFilePath: path.join(directory, "cache.json") });
  expect(report).toMatchObject({ status: "clean", ecosystem: "npm", packagesScanned: 1 });
});

it("scans both YAML documents and reports unsupported compact pnpm sources", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-pnpm13-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}, {}] }));
  const report = await scanDependencyFileText("pnpm-lock.yaml", `lockfileVersion: '9.0'
packages:
  tool@1.0.0:
    resolution: {integrity: sha512-fixture}
---
lockfileVersion: '13.0'
packages:
  demo@1.2.3:
    integrity: sha512-fixture
  alternate@1.0.0:
    integrity: sha512-fixture
    tarball: https://example.test/alternate.tgz
`, "fixture", { fetcher, cacheFilePath: path.join(directory, "cache.json") });
  expect(report).toMatchObject({ status: "incomplete", ecosystem: "npm", packagesScanned: 2 });
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).queries.map((query: { package: { name: string } }) => query.package.name))
    .toEqual(["tool", "demo"]);
});

it.each(["pylock.toml", "pylock.production.toml"])("queries public %s pins and marks direct sources incomplete", async name => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-pylock-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] }));
  const file = { name, webkitRelativePath: `app/${name}` };
  expect(dependencyFileContentType(name)).toBe("text/plain");
  expect(dependencyFileContentType("pylock.a.b.toml")).toBeUndefined();
  expect(folderCandidates([file])).toEqual([file]);
  const report = await scanDependencyFileText(file.name, `lock-version = "1.0"
created-by = "test"
[[packages]]
name = "demo_pkg"
version = "1.2.3"
[[packages.wheels]]
url = "https://files.pythonhosted.org/packages/demo_pkg-1.2.3-py3-none-any.whl"
hashes = {sha256 = "0000000000000000000000000000000000000000000000000000000000000000"}
[[packages]]
name = "local"
[packages.directory]
path = "./local"
`, "python", { fetcher, cacheFilePath: path.join(directory, "cache.json") });
  expect(report).toMatchObject({ status: "incomplete", ecosystem: "PyPI", packagesScanned: 1 });
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    queries: [{ package: { name: "demo-pkg", ecosystem: "PyPI" }, version: "1.2.3" }],
  });
});

async function scan(lockText: string, targetName: string, options: Parameters<typeof scanNpmLockText>[2] = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  return scanNpmLockText(lockText, targetName, { ...options, cacheFilePath: path.join(directory, "advisory-cache.json") });
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

it("recognizes exact-pin development and test requirements lists", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  for (const name of ["requirements-dev.txt", "requirements-test.txt", "requirements-prod.txt", "requirements-ci.txt"]) {
    expect(dependencyFileContentType(name)).toBe("text/plain");
    const report = await scanDependencyFileText(name, "pytest==8.3.4\n", "python", {
      fetcher: vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] })),
      cacheFilePath: path.join(directory, name + ".json"),
    });
    expect(report).toMatchObject({ status: "clean", ecosystem: "PyPI" });
  }
});

it("recognizes Bundler's gems.locked in a folder and scans its RubyGems pins", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  const entry = { name: "gems.locked", webkitRelativePath: "app/gems.locked" };
  expect(folderCandidates([entry])).toEqual([entry]);
  expect(dependencyFileContentType(entry.name)).toBe("text/plain");
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ results: [{}] }));
  const report = await scanDependencyFileText(entry.name, "GEM\n  remote: https://rubygems.org/\n  specs:\n    rack (3.1.0)\n", "ruby", {
    fetcher, cacheFilePath: path.join(directory, "advisory-cache.json"),
  });
  expect(report).toMatchObject({ status: "clean", ecosystem: "RubyGems" });
});

const lockText = JSON.stringify({
  name: "user-app",
  lockfileVersion: 3,
  packages: {
    "": { name: "user-app", version: "1.0.0" },
    "node_modules/demo-package": { version: "1.2.3" },
  },
});

const pipfile = {
  _meta: { "pipfile-spec": 6, sources: [{ name: "pypi", url: "https://pypi.org/simple", verify_ssl: true }] },
  default: { "Example_Lib": { version: "==1.2.3", markers: "python_version >= '3.9'" } },
  develop: { "example-lib": { version: "==1.2.3", index: "pypi" }, pytest: { version: "==8.3.4" } },
};

it("scans deno.lock npm pins but keeps mixed-source coverage incomplete", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(jsonResponse({ results: [{ vulns: [{ id: "TEST-1" }] }] }))
    .mockResolvedValueOnce(jsonResponse({ id: "TEST-1", summary: "Recorded test advisory" }));
  const lock = { version: "5", npm: { "demo-package@1.2.3": {} }, jsr: { "@std/assert@1.0.0": {} } };
  const report = await scanDependencyFileText("deno.lock", JSON.stringify(lock), "deno-app", {
    fetcher, cacheFilePath: path.join(directory, "advisory-cache.json"),
  });
  expect(report).toMatchObject({ status: "incomplete", packagesScanned: 1, vulnerablePackages: 1, ecosystem: "npm" });
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
    queries: [{ package: { name: "demo-package", ecosystem: "npm" }, version: "1.2.3" }],
  });
});

it("queries exact Gradle coordinates as Maven and keeps coverage incomplete for skipped entries", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
  const lock = "example:lib:1.2.3=runtimeClasspath\nexample:changing:1.0-SNAPSHOT=testClasspath\nempty=annotationProcessor\n";
  const report = await scanDependencyFileText("buildscript-gradle.lockfile", lock, "gradle-app", { fetcher,
    cacheFilePath: path.join(directory, "advisory-cache.json") });
  expect(report).toMatchObject({ status: "incomplete", packagesScanned: 1, ecosystem: "Maven" });
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
    queries: [{ package: { name: "example:lib", ecosystem: "Maven" }, version: "1.2.3" }],
  });
});

it("keeps public Yarn findings while skipping alternate sources", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(jsonResponse({ results: [{ vulns: [{ id: "TEST-1" }] }] }))
    .mockResolvedValueOnce(jsonResponse({ id: "TEST-1", summary: "Recorded test advisory" }));
  const lock = '# yarn lockfile v1\npublic-lib@^1.0.0:\n  version "1.0.0"\n  resolved "https://registry.yarnpkg.com/public-lib/-/public-lib-1.0.0.tgz"\nprivate-lib@2.0.0:\n  version "2.0.0"\n  resolved "https://example.test/private-lib.tgz"\n';
  const report = await scanDependencyFileText("yarn.lock", lock, "yarn-app", {
    fetcher, cacheFilePath: path.join(directory, "advisory-cache.json"),
  });
  expect(report).toMatchObject({ status: "incomplete", packagesScanned: 1, vulnerablePackages: 1, ecosystem: "npm" });
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
    queries: [{ package: { name: "public-lib", ecosystem: "npm" }, version: "1.0.0" }],
  });
});

it("scans pinned Pipenv dependencies from all groups with coordinate-only OSV queries", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-upload-test-"));
  temporaryDirectories.push(directory);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}, {}] }));
  await expect(scanDependencyFileText("Pipfile.lock", JSON.stringify(pipfile), "pipenv-app", {
    fetcher, cacheFilePath: path.join(directory, "advisory-cache.json"),
  })).resolves.toMatchObject({ status: "clean", ecosystem: "PyPI", packagesScanned: 2 });
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ queries: [
    { package: { name: "example-lib", ecosystem: "PyPI" }, version: "1.2.3" },
    { package: { name: "pytest", ecosystem: "PyPI" }, version: "8.3.4" },
  ] });
});

it("marks unsupported Pipenv sources incomplete without looking up private coordinates", async () => {
  const fetcher = vi.fn<typeof fetch>();
  const privateIndex = { ...pipfile, _meta: { ...pipfile._meta, sources: [{ name: "private", url: "https://packages.example/simple", verify_ssl: true }] } };
  const gitPackage = { ...pipfile, default: { example: { version: "==1.2.3", git: "https://git.example/private" } } };
  for (const lock of [privateIndex, gitPackage]) {
    await expect(scanDependencyFileText("Pipfile.lock", JSON.stringify(lock), "pipenv-app", { fetcher }))
      .resolves.toMatchObject({ status: "incomplete", ecosystem: "PyPI" });
  }
  expect(fetcher).not.toHaveBeenCalled();
});

describe("scanNpmLockText", () => {
  it("scans a user-selected lockfile without requiring a project directory", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));

    const report = await scan(lockText, "inventory-service", { fetcher });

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
    await expect(scan("{", "bad-app", { fetcher })).rejects.toThrow(/valid JSON/);
    await expect(scan(JSON.stringify({ lockfileVersion: 1, packages: {} }), "old-app", { fetcher }))
      .rejects.toThrow(/lockfileVersion 2 or 3/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("enforces byte and package-count limits", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(scan(lockText, "large-app", { fetcher, maxBytes: 8 })).rejects.toThrow(/maximum size/);
    await expect(scan(lockText, "many-packages", { fetcher, maxPackages: 0 })).rejects.toThrow(/package limit/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns incomplete rather than clean when OSV is unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("network timeout"));

    const report = await scan(lockText, "offline-app", { fetcher });

    expect(report).toMatchObject({ status: "incomplete", target: { name: "offline-app" }, packagesScanned: 1 });
    expect(report.error).toBe("network timeout");
  });
});

describe("scanDependencyFileText", () => {
  it("dispatches exactly pinned PyPI requirements to OSV", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-pypi-upload-test-"));
    temporaryDirectories.push(directory);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
    const report = await scanDependencyFileText("requirements.txt", "requests==2.32.3", "python-service", {
      fetcher,
      cacheFilePath: path.join(directory, "python-cache.json"),
    });
    expect(report).toMatchObject({ status: "clean", target: { name: "python-service" }, packagesScanned: 1 });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "requests", ecosystem: "PyPI" }, version: "2.32.3" }],
    });
  });

  it("dispatches registry Cargo.lock coordinates to OSV as crates.io", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-cargo-upload-test-"));
    temporaryDirectories.push(directory);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ results: [{}] }));
    const cargoLock = 'version = 4\n[[package]]\nname = "serde"\nversion = "1.0.203"\nsource = "registry+https://github.com/rust-lang/crates.io-index"';
    const report = await scanDependencyFileText("Cargo.lock", cargoLock, "rust-service", {
      fetcher,
      cacheFilePath: path.join(directory, "cargo-cache.json"),
    });
    expect(report).toMatchObject({ status: "clean", ecosystem: "crates.io", packagesScanned: 1 });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      queries: [{ package: { name: "serde", ecosystem: "crates.io" }, version: "1.0.203" }],
    });
  });

  it("marks Git dependencies as incomplete instead of presenting a clean crates.io scan", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-cargo-git-test-"));
    temporaryDirectories.push(directory);
    const fetcher = vi.fn<typeof fetch>();
    const cargoLock = 'version = 4\n[[package]]\nname = "serde"\nversion = "1.0.203"\nsource = "git+https://example.invalid/serde#abc"';
    const report = await scanDependencyFileText("Cargo.lock", cargoLock, "rust-service", {
      fetcher,
      cacheFilePath: path.join(directory, "cargo-cache.json"),
    });
    expect(report).toMatchObject({ status: "incomplete", ecosystem: "crates.io", packagesScanned: 0 });
    expect(report.error).toMatch(/unsupported Cargo source/);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
