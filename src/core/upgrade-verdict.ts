import type { CiStatus } from "./ci-upgrade.ts";
import type { DashboardTrial } from "./dashboard-trial.ts";

export interface UpgradeVerdict {
  tone: "ready" | "regression" | "inconclusive" | "pending";
  title: string;
  reason: string;
  coverage?: string;
}

const inconclusive = (reason: string, coverage?: string): UpgradeVerdict => ({
  tone: "inconclusive", title: "Inconclusive", reason, coverage,
});

export function preferredTrial(ciTime?: number, dockerTime?: number) {
  if (ciTime === undefined) return dockerTime === undefined ? null : "docker";
  return dockerTime !== undefined && dockerTime > ciTime ? "docker" : "ci";
}

export function ciVerdict(status: CiStatus | undefined, page: string, hasClick = false, unavailable = false): UpgradeVerdict {
  if (unavailable && !status) return inconclusive("KAVACH could not retrieve the GitHub Actions result.");
  if (status?.status !== "completed") return {
    tone: "pending", title: "Checks in progress", reason: "Waiting for the before-and-after GitHub Actions checks.",
  };
  const checks = ["Verify scanned lockfile", "Install dependencies", "Build frontend", "Browser smoke check"];
  const result = (phase: string, check: string) => status.checks.find(item => item.phase === phase && item.check === check)?.result;
  const coverage = `Configured checks: lockfile match, dependency install, frontend build, and a browser smoke check on ${page}${hasClick ? " with the configured click" : ""}.`;
  if (result("baseline", "Verify scanned lockfile") === "failure" || result("upgrade", "Verify scanned lockfile") === "failure") {
    return inconclusive("Lockfile verification failed. Check the project path and that the selected ref contains the scanned lockfile.", coverage);
  }
  if (!checks.every(check => result("baseline", check) === "success")) {
    return inconclusive("The baseline checks did not all pass. Review the before-upgrade logs.", coverage);
  }
  if (result("upgrade", checks[0]) !== "success" || result("upgrade", checks[1]) !== "success") {
    return inconclusive("The upgrade setup did not complete. Review the lockfile and dependency install logs.", coverage);
  }
  if (result("upgrade", "Build frontend") === "failure") return {
    tone: "regression", title: "Regression detected",
    reason: "The frontend built before the upgrade, but the build failed afterward.", coverage,
  };
  if (status.conclusion === "success" && checks.every(check => result("upgrade", check) === "success")) {
    return { tone: "ready", title: "Ready for review", reason: "The frontend built and the configured browser check passed before and after the upgrade.", coverage };
  }
  return inconclusive("The upgrade checks did not all pass. Review the workflow logs for the failed or missing step.", coverage);
}

export function dockerVerdict(report: Pick<DashboardTrial, "status" | "checks" | "error" | "checkScript">): UpgradeVerdict {
  const script = report.checkScript ?? "test";
  const command = script === "test" ? "npm test" : `npm run ${script}`;
  const label = { test: "project tests", build: "project build", typecheck: "type check", lint: "lint check" }[script];
  const coverage = `Configured checks: dependency installation and ${command} before and after the upgrade.`;
  const before = report.checks.find(check => check.name === "baseline " + command);
  const after = report.checks.find(check => check.name === "upgrade " + command);
  if (before?.exit === 0 && typeof after?.exit === "number" && after.exit !== 0) return {
    tone: "regression", title: "Regression detected", reason: `The ${label} passed before the upgrade and failed afterward.`, coverage,
  };
  if (before?.exit === 0 && after?.exit === 0 && report.status === `project-${script}s-passed`) return {
    tone: "ready", title: "Ready for review", reason: `The ${label} passed before and after the upgrade.`, coverage,
  };
  return inconclusive(report.error ? report.error.replace(/^Error: /, "") : "The trial did not record a passing check for both versions.",
    before || after ? coverage : undefined);
}
