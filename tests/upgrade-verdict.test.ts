import { expect, it } from "vitest";
import { ciVerdict, dockerVerdict, preferredTrial } from "../src/core/upgrade-verdict";
import type { CiStatus } from "../src/core/ci-upgrade";
import { requiredCiChecks } from "../src/core/ci-upgrade";

const checks = ["Verify scanned lockfile", "Install dependencies", "Build frontend", "Browser smoke check"];
const successful: CiStatus = {
  status: "completed", conclusion: "success",
  checks: ["baseline", "upgrade"].flatMap(phase => checks.map(check => ({ phase, check, result: "success" }))),
};

function failed(phase: string, check: string): CiStatus {
  return { ...successful, conclusion: "failure", checks: successful.checks.map(item =>
    item.phase === phase && item.check === check ? { ...item, result: "failure" } : item) };
}

it("requires complete, passing CI evidence for a ready verdict", () => {
  expect(ciVerdict(successful, "/").title).toBe("Ready for review");
  expect(ciVerdict({ ...successful, checks: [] }, "/").title).toBe("Inconclusive");
  expect(ciVerdict({ ...successful, status: "in_progress" }, "/").title).toBe("Checks in progress");
});

it("blocks a verdict when a selected check is missing and identifies an API regression", () => {
  const required = requiredCiChecks("test", "/api/health");
  expect(ciVerdict(successful, "/", false, false, undefined, required).title).toBe("Inconclusive");
  const results = ["baseline", "upgrade"].flatMap(phase => required.map(check => ({
    phase, check, result: phase === "upgrade" && check === "Required API check" ? "failure" : "success",
  })));
  expect(ciVerdict({ ...successful, conclusion: "failure", checks: [...successful.checks, ...results] },
    "/", false, false, undefined, required).firstFailure).toEqual({ category: "Post-upgrade regression", step: "Required API check" });
});

it("distinguishes a build regression from baseline, setup, and ambiguous browser failures", () => {
  expect(ciVerdict(failed("upgrade", "Build frontend"), "/").title).toBe("Regression detected");
  expect(ciVerdict(failed("baseline", "Build frontend"), "/").title).toBe("Inconclusive");
  expect(ciVerdict(failed("upgrade", "Install dependencies"), "/").title).toBe("Inconclusive");
  expect(ciVerdict(failed("upgrade", "Browser smoke check"), "/").title).toBe("Inconclusive");
});

it("requires the same named check to pass before failing after the Docker upgrade", () => {
  const checks = [{ name: "baseline npm test", exit: 0, diagnostic: "" }, { name: "upgrade npm test", exit: 1, diagnostic: "" }];
  expect(dockerVerdict({ checks, status: "incomplete", error: "test failed" }).title).toBe("Regression detected");
  expect(dockerVerdict({ checks: [], status: "incomplete", error: "Docker unavailable" }).title).toBe("Inconclusive");
});

it("selects the latest recorded run across CI and Docker", () => {
  expect(preferredTrial(200, 100)).toBe("ci");
  expect(preferredTrial(100, 200)).toBe("docker");
  expect(preferredTrial(undefined, undefined)).toBeNull();
});

it("names the earliest failed step and distinguishes setup, baseline, and after-upgrade failures", () => {
  const twoFailures = failed("upgrade", "Verify scanned lockfile");
  twoFailures.checks = twoFailures.checks.map(item => item.phase === "baseline" && item.check === "Build frontend"
    ? { ...item, result: "failure" } : item).reverse();
  expect(ciVerdict(twoFailures, "/").firstFailure).toEqual({ category: "Baseline failure", step: "Build frontend" });
  expect(ciVerdict(failed("upgrade", "Install dependencies"), "/").firstFailure).toEqual({ category: "Setup failure", step: "Install dependencies" });
  expect(ciVerdict(failed("upgrade", "Build frontend"), "/").firstFailure).toEqual({ category: "Post-upgrade regression", step: "Build frontend" });
  expect(ciVerdict(failed("upgrade", "Browser smoke check"), "/").firstFailure).toEqual({ category: "Post-upgrade check failure", step: "Browser smoke check" });
  expect(dockerVerdict({ status: "incomplete", error: "Docker unavailable", checks: [] }).firstFailure)
    .toEqual({ category: "Setup failure", step: "Docker trial setup" });
});

it("uses the proof of an assertion failure in an approved before-and-after browser check", () => {
  const targeted = (before: string, after: string): CiStatus => ({ ...successful,
    conclusion: before === "success" && after === "success" ? "success" : "failure",
    checks: [...successful.checks,
      { phase: "baseline", check: "Confirm browser check outcome", result: before },
      { phase: "upgrade", check: "Confirm browser check outcome", result: after },
    ],
  });
  const verdict = (status: CiStatus) => ciVerdict(status, "/projects", true, false, "Open project list");
  expect(verdict(targeted("success", "failure"))).toMatchObject({ tone: "regression",
    firstFailure: { category: "Post-upgrade regression", step: "Open project list" } });
  expect(verdict(targeted("failure", "failure"))).toMatchObject({ tone: "inconclusive",
    firstFailure: { category: "Baseline failure", step: "Open project list" } });
  expect(verdict(targeted("success", "success")).reason).toContain("Open project list");
  expect(verdict(targeted("success", "skipped")).tone).toBe("inconclusive");
  expect(verdict(failed("upgrade", "Browser smoke check")).tone).toBe("inconclusive");
});
