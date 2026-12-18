import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scanNpmLockText } from "../src/core/upload-scan";
import { scanDependencyFileText } from "../src/core/upload-scan";
import { dependencyFileContentType, folderCandidates } from "../src/core/folder-scan";

const temporaryDirectories: string[] = [];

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
