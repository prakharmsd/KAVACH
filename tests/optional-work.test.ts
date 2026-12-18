import { it, expect, vi } from "vitest";
import { migrateDefaultImport, namedMigrationExport } from "../src/core/default-import-migration";
import { collectTestFiles, testPhase } from "../src/core/container-tests";
import { checkWorkspaceManifest, workspacePath } from "../src/core/docker-workspaces";
import { trialInput } from "../src/core/project-trial";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { publishReviewed } from "../src/core/draft-publication";
import { availableProjectChecks } from "../src/core/project-check";
import { dockerVerdict } from "../src/core/upgrade-verdict";
import { proposalActionArgs, type ProposalPullRequest } from "../src/core/proposal-actions";
it("rewrites only the matching runtime default import", () => {
  expect(migrateDefaultImport("import match from 'minimatch';", "minimatch", "minimatch")).toBe("import { minimatch as match } from 'minimatch';");
  expect(migrateDefaultImport("import type Cache from 'lru-cache';", "lru-cache", "LRUCache")).toContain("import type Cache");
  expect(namedMigrationExport("lru-cache", 6, 11)).toBe("LRUCache");
  expect(namedMigrationExport("lru-cache", 6, 9)).toBe("LRUCache");
  expect(namedMigrationExport("lru-cache", 7, 10)).toBe("LRUCache");
  expect(namedMigrationExport("lru-cache", 8, 9)).toBe("LRUCache");
  expect(namedMigrationExport("lru-cache", 9, 10)).toBeUndefined();
});

it("installs workspace manifests before disconnect and runs only the selected workspace script offline", () => {
  const docker = vi.fn<(args: string[], input?: string, label?: string) => string>(() => "");
  testPhase(docker, "baseline", "fixture", "{}", "{}", { "packages/web/Page.astro": "fixture" }, "build",
    "packages/web", { "packages/web/package.json": "{}" });
  const calls = docker.mock.calls;
  expect(JSON.parse(calls[1][1] ?? "{}")).toHaveProperty(["packages/web/package.json"], "{}");
  expect(calls.findIndex(([args]) => args[0] === "network")).toBeLessThan(
    calls.findIndex(([args]) => args.includes("--workspace=./packages/web")));
  expect(workspacePath("../outside")).toBe(false);
  expect(() => checkWorkspaceManifest('{"dependencies":{"demo":"file:../other"}}')).toThrow(/public npm/);
});

it("uses the selected workspace's nested locked version for a Docker proposal", () => {
  const workspace = "packages/web";
  const lock = { lockfileVersion: 3, packages: {
    [workspace]: { name: "web" },
    "node_modules/web": { link: true, resolved: workspace },
    "node_modules/tool": { version: "1.0.0" },
    [workspace + "/node_modules/tool"]: { version: "2.0.0" },
  } };
  const manifest = { dependencies: { tool: "^2.0.0" } };
  expect(trialInput(manifest, lock, "tool", "3.0.0", workspace, [workspace + "/package.json"]).from).toBe("2.0.0");
  expect(() => trialInput(manifest, lock, "tool", "1.5.0", workspace, [workspace + "/package.json"])).toThrow(/newer/);
});

it("proposes the minimatch v10 named import and packs offline API integration fixtures", async () => {
  expect(namedMigrationExport("minimatch", 5, 10)).toBe("minimatch");
  expect(namedMigrationExport("minimatch", 5, 11)).toBe("minimatch");
  const folder = await mkdtemp(path.join(tmpdir(), "kavach-integration-fixture-"));
  try {
    await writeFile(path.join(folder, "seed.sql"), "SELECT 1");
    await writeFile(path.join(folder, "query.graphql"), "query { status }");
    await writeFile(path.join(folder, ".env"), "IGNORED=1");
    expect(await collectTestFiles(folder)).toEqual({
      "seed.sql": { base64: Buffer.from("SELECT 1").toString("base64") },
      "query.graphql": { base64: Buffer.from("query { status }").toString("base64") },
    });
  } finally { await rm(folder, { recursive: true, force: true }); }
});

it("binds auto-merge and draft rollback to the reviewed KAVACH pull request commits", () => {
  const head = "a".repeat(40);
  const merged = "b".repeat(40);
  const pr: ProposalPullRequest = { headRefName: "kavach/upgrade-0123456789abcdef", headRefOid: head, state: "OPEN",
    isDraft: false, isCrossRepository: false, mergeCommit: null };
  expect(proposalActionArgs("auto-merge", "owner/repo", "42", pr, head)).toContain("--match-head-commit");
  expect(() => proposalActionArgs("auto-merge", "owner/repo", "42", pr, merged)).toThrow(/reviewed/);
  expect(() => proposalActionArgs("auto-merge", "owner/repo", "42", { ...pr, isDraft: true }, head)).toThrow(/draft/i);
  expect(proposalActionArgs("rollback", "owner/repo", "42", { ...pr, state: "MERGED", mergeCommit: { oid: merged } }, merged))
    .toEqual(["pr", "revert", "42", "--repo", "github.com/owner/repo", "--draft"]);
});
it("proposes a mkdirp 1 → 3 runtime import migration while preserving the local name", () => {
  const exportName = namedMigrationExport("mkdirp", 1, 3);
  expect(exportName).toBe("mkdirp");
  expect(namedMigrationExport("mkdirp", 0, 3)).toBeUndefined();
  expect(migrateDefaultImport("import makeDir from 'mkdirp';\nawait makeDir('output');", "mkdirp", exportName!))
    .toBe("import { mkdirp as makeDir } from 'mkdirp';\nawait makeDir('output');");
});

it("limits the rimraf named-import migration to a version pair with the promise-based API", () => {
  expect(namedMigrationExport("rimraf", 4, 5)).toBe("rimraf");
  expect(namedMigrationExport("rimraf", 4, 6)).toBe("rimraf");
  expect(namedMigrationExport("rimraf", 3, 5)).toBeUndefined();
  expect(migrateDefaultImport("import remove from 'rimraf';", "rimraf", "rimraf")).toBe("import { rimraf as remove } from 'rimraf';");
});

it("proposes the glob 8 or 9 to 10 named import while preserving its local binding", () => {
  expect(namedMigrationExport("glob", 9, 10)).toBe("glob");
  expect(namedMigrationExport("glob", 8, 10)).toBe("glob");
  expect(migrateDefaultImport("import matchFiles from 'glob';", "glob", "glob")).toBe("import { glob as matchFiles } from 'glob';");
});

it("detects and runs a typecheck-only project script after disconnecting networking", () => {
  expect(availableProjectChecks({ scripts: { typecheck: "tsc --noEmit" } })).toEqual(["typecheck"]);
  const docker = vi.fn<(args: string[], input?: string, label?: string) => string>(() => "");
  testPhase(docker, "upgrade", "sample", "{}", "{}", { "index.ts": "export {}" }, "typecheck");
  const calls = docker.mock.calls;
  expect(calls[0][0]).toContain("/tmp:rw,exec,nosuid,nodev,size=768m");
  const check = calls.findIndex(([, ,label]) => label === "upgrade npm run typecheck");
  expect(check).toBeGreaterThan(calls.findIndex(([args]) => args[0] === "network"));
  expect(calls[check][0]).toEqual(["exec", "-i", "sample", "npm", "--ignore-scripts", "run", "typecheck"]);
  const checks = ["baseline", "upgrade"].map(phase => ({ name: `${phase} npm run typecheck`, exit: 0, diagnostic: "" }));
  expect(dockerVerdict({ checkScript: "typecheck", status: "project-typechecks-passed", error: "", checks }))
    .toMatchObject({ title: "Ready for review", reason: "The type check passed before and after the upgrade." });
  checks[1].exit = 1;
  expect(dockerVerdict({ checkScript: "typecheck", status: "incomplete", error: "", checks }))
    .toMatchObject({ title: "Regression detected" });
});

it("verifies a lint-only npm project using the same isolated command on each version", () => {
  expect(availableProjectChecks({ scripts: { lint: "eslint ." } })).toEqual(["lint"]);
  const docker = vi.fn<(args: string[], input?: string, label?: string) => string>(() => "");
  testPhase(docker, "baseline", "sample", "{}", "{}", {}, "lint");
  expect(docker.mock.calls).toContainEqual([["exec", "-i", "sample", "npm", "--ignore-scripts", "run", "lint"], undefined, "baseline npm run lint"]);
});
it("disconnects networking before delivering source or running tests", () => {
  const docker = vi.fn(() => "");
  testPhase(docker, "baseline", "sample", "{}", "{}", {"test.js":"sample source"});
  const calls = docker.mock.calls as unknown as [string[], string?, string?][];
  const disconnect = calls.findIndex(([args]) => args[0] === "network");
  expect(disconnect).toBeGreaterThan(0);
  expect(calls.findIndex(([,input]) => input?.includes("sample source"))).toBeGreaterThan(disconnect);
  expect(calls.at(-1)?.[0]).toEqual(["rm","-f","sample"]);
});
it("runs the opted-in build with lifecycle hooks disabled after disconnecting networking", () => {
  const docker = vi.fn<(args: string[], input?: string, label?: string) => string>(() => "");
  testPhase(docker, "baseline", "sample", "{}", "{}", {"index.html":"<!doctype html>"}, "build");
  const calls = docker.mock.calls;
  const build = calls.findIndex(([, ,label]) => label === "baseline npm run build");
  expect(build).toBeGreaterThan(calls.findIndex(([args]) => args[0] === "network"));
  expect(calls[build][0]).toEqual(["exec","-i","sample","npm","--ignore-scripts","run","build"]);
});
it("requires the exact reviewed digest before publishing", async () => {
  const api = vi.fn();
  await expect(publishReviewed(api, {repo:"a/b",base:"main",commit:"abc",tree:"def",files:[],summary:"x"}, "wrong")).rejects.toThrow(/review/i);
  expect(api).not.toHaveBeenCalled();
});

it("opens a draft only against the reviewed base and tree", async () => {
  const {reviewDigest} = await import("../src/core/draft-publication");
  const review = {repo:"example/service",base:"main",commit:"base-sha",tree:"base-tree",summary:"Upgrade example",files:[{path:"package.json",mode:"100644" as const,content:"{}"}]};
  const api = vi.fn().mockResolvedValueOnce({object:{sha:"base-sha"}}).mockResolvedValueOnce({sha:"new-tree"})
    .mockResolvedValueOnce([]).mockResolvedValueOnce({sha:"new-commit"}).mockResolvedValueOnce({}).mockResolvedValueOnce([])
    .mockResolvedValueOnce({html_url:"draft-url"});
  expect(await publishReviewed(api,review,reviewDigest(review))).toBe("draft-url");
  expect(api.mock.calls.at(-1)?.[1]).toMatchObject({base:"main",draft:true});
  const moved = vi.fn().mockResolvedValueOnce({object:{sha:"changed"}});
  await expect(publishReviewed(moved,review,reviewDigest(review))).rejects.toThrow(/moved/);
  expect(moved).toHaveBeenCalledTimes(1);
});
