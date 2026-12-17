import { access, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeVulnerablePackageImports } from "../src/core/impact-analysis";
import { buildAuditReport } from "../src/core/report";
import type { PackageVulnerabilities } from "../src/core/osv";

const temporaryDirectories: string[] = [];

async function project(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kavach-impact-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

function findings(): ReturnType<typeof buildAuditReport> {
  const packages: PackageVulnerabilities[] = [{
    package: { name: "demo-package", version: "1.2.3", path: "node_modules/demo-package" },
    vulnerabilities: [
      { id: "GHSA-demo" },
      { id: "GHSA-another" },
    ],
  }, {
    package: { name: "@scope/tool", version: "4.5.6", path: "node_modules/@scope/tool" },
    vulnerabilities: [{ id: "GHSA-scoped" }],
  }];
  return buildAuditReport("sample-project", packages);
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("read-only source import impact analysis", () => {
  it("follows an emitted .js reference to a matching TSX source", async () => {
    const root = await project();
    await writeFile(path.join(root, "index.ts"), 'export { Component } from "./component.js";');
    await writeFile(path.join(root, "component.tsx"), 'import "demo-package"; export const Component = () => <div />;');
    const result = await analyzeVulnerablePackageImports(root, findings(), "scan", "index.ts");
    expect(result.packages.find(item => item.packageName === "demo-package")?.entryTrace).toEqual(["index.ts", "component.tsx"]);
  });
  it("traces TypeScript import-equals and literal template imports as possible runtime paths", async () => {
    const root = await project();
    await writeFile(path.join(root, "index.cts"), 'import load = require("./service.cjs"); import type Helper = require("@scope/tool");');
    await writeFile(path.join(root, "service.cts"), 'void import(`demo-package`);');
    const result = await analyzeVulnerablePackageImports(root, findings(), "scan", "index.cts");
    expect(result.packages.find(item => item.packageName === "demo-package")?.entryTrace).toEqual(["index.cts", "service.cts"]);
    expect(result.packages.find(item => item.packageName === "@scope/tool")?.entryTrace).toBeUndefined();
  });
  it("traces relative runtime imports while excluding type-only and disconnected references", async () => {
    const root = await project();
    await writeFile(path.join(root, "index.ts"), 'import "./service.js"; import type { Foo } from "@scope/tool";');
    await writeFile(path.join(root, "service.ts"), 'export { run } from "demo-package";');
    await writeFile(path.join(root, "unused.ts"), 'import "@scope/tool";');
    const result = await analyzeVulnerablePackageImports(root, findings(), "scan", "index.ts");
    expect(result.entry?.status).toBe("traced");
    expect(result.packages.find(item => item.packageName === "demo-package")?.entryTrace).toEqual(["index.ts", "service.ts"]);
    expect(result.packages.find(item => item.packageName === "@scope/tool")?.entryTrace).toBeUndefined();
  });
  it("counts literal import forms and reports matching project-relative files", async () => {
    const root = await project();
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, "src", "app.ts"), [
      'import { run } from "demo-package/subpath";',
      'export { parse } from "@scope/tool/parser";',
      'const lazy = import("demo-package");',
      'type RemoteModule = import("demo-package").Thing;',
      'const required = require("demo-package/legacy");',
      'const resolved = require.resolve("demo-package/legacy");',
      'const withOptions = import("demo-package", { with: { type: "json" } });',
      'import local from "./local.js";',
      'import fs from "node:fs";',
      'const dynamicName = "demo-package";',
      'import(dynamicName);',
    ].join("\n"), "utf8");
    await writeFile(path.join(root, "src", "other.jsx"), 'const value = require("demo-package");\n', "utf8");

    const result = await analyzeVulnerablePackageImports(root, findings(), "scan-123");

    expect(result).toMatchObject({
      scan: { id: "scan-123", status: "findings", vulnerablePackages: 2 },
      analysisStatus: "complete",
      sourceFilesAnalyzed: 2,
      sourceFilesSkipped: 0,
    });
    expect(result.packages).toEqual([
      {
        packageName: "@scope/tool",
        installedVersions: ["4.5.6"],
        advisoryIds: ["GHSA-scoped"],
        referenceCount: 1,
        sourceFiles: ["src/app.ts"],
      },
      {
        packageName: "demo-package",
        installedVersions: ["1.2.3"],
        advisoryIds: ["GHSA-another", "GHSA-demo"],
        referenceCount: 7,
        sourceFiles: ["src/app.ts", "src/other.jsx"],
      },
    ]);
  });

  it("skips dependency/build trees and does not execute discovered source", async () => {
    const root = await project();
    await mkdir(path.join(root, "node_modules", "demo-package"), { recursive: true });
    await mkdir(path.join(root, ".next"), { recursive: true });
    await writeFile(path.join(root, "node_modules", "demo-package", "index.js"), 'require("demo-package");\n', "utf8");
    await writeFile(path.join(root, ".next", "server.js"), 'require("demo-package");\n', "utf8");
    const marker = path.join(root, "executed.txt");
    await writeFile(path.join(root, "src.js"), `require("demo-package");\nrequire("node:fs").writeFileSync(${JSON.stringify(marker)}, "bad");\n`, "utf8");

    const result = await analyzeVulnerablePackageImports(root, findings(), "scan-safe");

    expect(result.analysisStatus).toBe("complete");
    expect(result.packages.find((item) => item.packageName === "demo-package")).toMatchObject({
      referenceCount: 1,
      sourceFiles: ["src.js"],
    });
    await expect(access(marker)).rejects.toThrow();
  });

  it("marks malformed source as partial instead of treating missing references as proof", async () => {
    const root = await project();
    await writeFile(path.join(root, "broken.ts"), 'import { x } from "demo-package"; const = ;', "utf8");

    const result = await analyzeVulnerablePackageImports(root, findings(), "scan-partial");

    expect(result).toMatchObject({ analysisStatus: "partial", sourceFilesAnalyzed: 0, sourceFilesSkipped: 1 });
  });
});
