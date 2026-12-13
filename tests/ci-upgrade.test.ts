import { expect, it } from "vitest";
import { ciInputs, ciChecks, ciProgress, ciDuration, ciAttemptUrl, githubCliError } from "../src/core/ci-upgrade";

const request = { repo: "owner/repo", ref: "main", project: "apps/frontend", name: "vite", to: "6.4.4",
  page: "/", ready: "main", click: "button", expected: ".success", approved: true };

it("only accepts project-root-relative npm workspace paths", () => {
  expect(ciInputs({ ...request, workspace: "packages/frontend" })?.workspace).toBe("packages/frontend");
  for (const workspace of ["../frontend", "/frontend", "packages/node_modules/demo", "packages\\frontend", "."]) {
    expect(ciInputs({ ...request, workspace })).toBeNull();
  }
});

it("makes the Next.js preset explicit while accepting old Vite requests", () => {
  expect(ciInputs(request)?.framework).toBeUndefined();
  expect(ciInputs({ ...request, framework: "next" })?.framework).toBe("next");
  expect(ciInputs({ ...request, framework: "sveltekit" })?.framework).toBe("sveltekit");
  expect(ciInputs({ ...request, framework: "astro" })?.framework).toBe("astro");
  expect(ciInputs({ ...request, framework: "custom server" })).toBeNull();
});

it("allows only repository-relative projects and loopback-relative smoke pages", () => {
  expect(ciInputs(request)).toMatchObject({ name: "vite", page: "/", click: "button" });
  expect(ciInputs({ ...request, project: "../other" })).toBeNull();
  expect(ciInputs({ ...request, page: "//other.test" })).toBeNull();
  expect(ciInputs({ ...request, expected: "" })).toBeNull();
  expect(ciInputs({ ...request, approved: false })).toBeNull();
});

it("validates opt-in script names and a local API assertion", () => {
  expect(ciInputs({ ...request, scripts: "typecheck,test,test", apiPath: "/api/health", apiExpected: "healthy" }))
    .toMatchObject({ scripts: "test,typecheck", apiPath: "/api/health", apiExpected: "healthy" });
  expect(ciInputs({ ...request, scripts: "test,custom" })).toBeNull();
  expect(ciInputs({ ...request, apiPath: "//external.test/api" })).toBeNull();
  expect(ciInputs({ ...request, apiExpected: "healthy" })).toBeNull();
});

it("links an attempt to its own logs and rejects an invalid reference", () => {
  expect(ciAttemptUrl("owner/repo", 123, 2)).toBe("https://github.com/owner/repo/actions/runs/123/attempts/2");
  expect(ciAttemptUrl("../repo", 123, 2)).toBeUndefined();
  expect(ciAttemptUrl("owner/repo", 123, 0)).toBeUndefined();
});

it("distinguishes queued jobs from running checks and formats completed duration", () => {
  expect(ciProgress([
    { name: "baseline", status: "queued" },
    { name: "upgrade", status: "in_progress", steps: [{ name: "Browser smoke check", status: "in_progress", conclusion: null }] },
  ])).toEqual([
    { phase: "baseline", status: "queued", activeStep: undefined },
    { phase: "upgrade", status: "in_progress", activeStep: "Browser smoke check" },
  ]);
  expect(ciDuration("2026-12-08T19:00:00Z", "2026-12-08T19:01:09Z", Date.parse("2026-12-08T19:02:00Z"))).toBe("1m 09s");
  expect(ciDuration(undefined, undefined, 0)).toBeNull();
});

it("explains common CI setup failures without displaying raw CLI output", () => {
  expect(githubCliError({ stderr: "To get started with GitHub CLI, please run: gh auth login" })).toContain("sign in");
  expect(githubCliError({ stderr: "gh: HTTP 404: Not Found; secret" }, true)).toMatch(/workflow.*ref/i);
  expect(githubCliError({ stderr: "gh: HTTP 404: Not Found; secret" }, true)).not.toContain("secret");
  expect(githubCliError({ stderr: "gh: HTTP 422: No ref found" })).toContain("branch or tag");
});

it("labels a skipped smoke check separately from a failed build", () => {
  expect(ciChecks([{name:"baseline", steps:[{name:"Build frontend", conclusion:"failure"},
    {name:"Browser smoke check", conclusion:"skipped"}]}])).toEqual([
      { phase:"baseline", check:"Build frontend", result:"failure" },
      { phase:"baseline", check:"Browser smoke check", result:"skipped" },
    ]);
});

it("keeps an approved check name and includes the workflow assertion step", () => {
  expect(ciInputs({ ...request, checkTitle: " Open the project list " })?.checkTitle).toBe("Open the project list");
  expect(ciInputs({ ...request, checkTitle: " \r\nOpen the project list" })).toBeNull();
  expect(ciInputs({ ...request, approved: false, checkTitle: "Open the project list" })).toBeNull();
  expect(ciChecks([{ name: "upgrade", steps: [{ name: "Confirm browser check outcome", conclusion: "failure" }] }]))
    .toEqual([{ phase: "upgrade", check: "Confirm browser check outcome", result: "failure" }]);
});
