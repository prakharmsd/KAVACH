import { it, expect, vi } from "vitest";
import { migrateDefaultImport } from "../src/core/default-import-migration";
import { testPhase } from "../src/core/container-tests";
import { publishReviewed } from "../src/core/draft-publication";
it("rewrites only the matching runtime default import", () => {
  expect(migrateDefaultImport("import match from 'minimatch';", "minimatch", "minimatch")).toBe("import { minimatch as match } from 'minimatch';");
  expect(migrateDefaultImport("import type Cache from 'lru-cache';", "lru-cache", "LRUCache")).toContain("import type Cache");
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
