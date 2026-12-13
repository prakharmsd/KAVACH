import { browserOutcomeStep, browserSmokeStep, dependencyTreeStep, type CiStatus } from "./ci-upgrade.ts";
import type { DashboardTrial } from "./dashboard-trial.ts";

export interface UpgradeVerdict {
  tone: "ready" | "regression" | "inconclusive" | "pending";
  title: string;
  reason: string;
  coverage?: string;
  firstFailure?: { category: "Setup failure" | "Baseline failure" | "Post-upgrade regression" | "Post-upgrade check failure"; step: string };
}

const inconclusive = (reason: string, coverage?: string, firstFailure?: UpgradeVerdict["firstFailure"]): UpgradeVerdict => ({
  tone: "inconclusive", title: "Inconclusive", reason, coverage, firstFailure,
});

export function preferredTrial(ciTime?: number, dockerTime?: number) {
  if (ciTime === undefined) return dockerTime === undefined ? null : "docker";
  return dockerTime !== undefined && dockerTime > ciTime ? "docker" : "ci";
}

export function ciVerdict(status: CiStatus | undefined, page: string, hasClick = false, unavailable = false, checkTitle?: string,
  required: readonly string[] = []): UpgradeVerdict {
  if (unavailable && !status) return inconclusive("KAVACH could not retrieve the GitHub Actions result.");
  if (status?.status !== "completed") return {
    tone: "pending", title: "Checks in progress", reason: "Waiting for the before-and-after GitHub Actions checks.",
  };
  const checks = ["Verify scanned lockfile", "Install dependencies", "Build frontend", browserSmokeStep];
  if (status.checks.some(item => item.check === browserOutcomeStep)) checks.push(browserOutcomeStep);
  const result = (phase: string, check: string) => status.checks.find(item => item.phase === phase && item.check === check)?.result;
  const browserLabel = checkTitle ?? "Browser smoke check";
  const extraChecks = [...(status.checks.some(item => item.check === dependencyTreeStep) ? [dependencyTreeStep] : []), ...required];
  const coverage = `Configured checks: lockfile match, dependency install, frontend build, and ${browserLabel} on ${page}${hasClick ? " with the configured click" : ""}.` +
    (extraChecks.length ? ` Additional checks: ${extraChecks.join(", ")}.` : "");
  const orderedSteps = [...checks.slice(0, 2), "Upload installed lockfile", ...checks.slice(2), ...extraChecks];
  const failed = ["baseline", "upgrade"].flatMap(phase => orderedSteps.map(step => ({ phase, step })))
    .find(({ phase, step }) => result(phase, step) === "failure" || result(phase, step) === "timed_out");
  const baselinePassed = checks.every(check => result("baseline", check) === "success");
  const buildRegression = baselinePassed &&
    checks.slice(0, 2).every(check => result("upgrade", check) === "success") && result("upgrade", "Build frontend") === "failure";
  const browserRegression = baselinePassed && checks.slice(0, 4).every(check => result("upgrade", check) === "success") &&
    result("upgrade", browserOutcomeStep) === "failure";
  const firstFailure: UpgradeVerdict["firstFailure"] = failed && { step: failed.step === browserOutcomeStep ? browserLabel : failed.step,
    category: orderedSteps.indexOf(failed.step) < 3 ? "Setup failure" : failed.phase === "baseline" ? "Baseline failure" :
      (failed.step === "Build frontend" && buildRegression) || (failed.step === browserOutcomeStep && browserRegression)
        ? "Post-upgrade regression" : "Post-upgrade check failure" };
  if (result("baseline", "Verify scanned lockfile") === "failure" || result("upgrade", "Verify scanned lockfile") === "failure") {
    return inconclusive("Lockfile verification failed. Check the project path and that the selected ref contains the scanned lockfile.", coverage, firstFailure);
  }
  if (!baselinePassed) {
    if (firstFailure?.step === browserLabel && result("baseline", browserOutcomeStep) === "failure") {
      return inconclusive(`The baseline failed “${browserLabel}”. Review the chosen page and expected behavior before retrying.`, coverage, firstFailure);
    }
    return inconclusive("The baseline checks did not all pass. Review the before-upgrade logs.", coverage, firstFailure);
  }
  if (result("upgrade", checks[0]) !== "success" || result("upgrade", checks[1]) !== "success") {
    return inconclusive("The upgrade setup did not complete. Review the lockfile and dependency install logs.", coverage, firstFailure);
  }
  if (result("upgrade", "Build frontend") === "failure") return {
    tone: "regression", title: "Regression detected",
    reason: "The frontend built before the upgrade, but the build failed afterward.", coverage, firstFailure,
  };
  if (browserRegression) return { tone: "regression", title: "Regression detected",
    reason: `“${browserLabel}” passed before the upgrade and failed afterward.`, coverage, firstFailure };
  const blocked = extraChecks.find(check => result("baseline", check) !== "success" || result("upgrade", check) !== "success");
  if (blocked) {
    if (checks.every(check => result("upgrade", check) === "success") &&
      result("baseline", blocked) === "success" && result("upgrade", blocked) === "failure") {
      return { tone: "regression", title: "Regression detected",
        reason: `“${blocked}” passed before the upgrade and failed afterward.`, coverage,
        firstFailure: { category: "Post-upgrade regression", step: blocked } };
    }
    return inconclusive(`“${blocked}” needs a passing result in both phases.`, coverage, firstFailure);
  }
  if (status.conclusion === "success" && checks.every(check => result("upgrade", check) === "success")) {
    return { tone: "ready", title: "Ready for review", reason: checkTitle ? `The frontend built and “${checkTitle}” passed before and after the upgrade.` :
      "The frontend built and the configured browser check passed before and after the upgrade.", coverage };
  }
  return inconclusive("The upgrade checks did not all pass. Review the workflow logs for the failed or missing step.", coverage, firstFailure);
}

export function dockerVerdict(report: Pick<DashboardTrial, "status" | "checks" | "error" | "checkScript">): UpgradeVerdict {
  const script = report.checkScript ?? "test";
  const command = script === "test" ? "npm test" : `npm run ${script}`;
  const label = { test: "project tests", build: "project build", typecheck: "type check", lint: "lint check" }[script];
  const coverage = `Configured checks: dependency installation and ${command} before and after the upgrade.`;
  const before = report.checks.find(check => check.name === "baseline " + command);
  const after = report.checks.find(check => check.name === "upgrade " + command);
  const regression = before?.exit === 0 && typeof after?.exit === "number" && after.exit !== 0;
  const failed = report.checks.find(check => check.exit !== 0);
  const firstFailure: UpgradeVerdict["firstFailure"] = failed ? { step: failed.name,
    category: failed === before ? "Baseline failure" : failed === after ? regression ? "Post-upgrade regression" : "Post-upgrade check failure" : "Setup failure" }
    : report.error && !before ? { category: "Setup failure", step: "Docker trial setup" } : undefined;
  if (regression) return {
    tone: "regression", title: "Regression detected", reason: `The ${label} passed before the upgrade and failed afterward.`, coverage, firstFailure,
  };
  if (before?.exit === 0 && after?.exit === 0 && report.status === `project-${script}s-passed`) return {
    tone: "ready", title: "Ready for review", reason: `The ${label} passed before and after the upgrade.`, coverage,
  };
  return inconclusive(report.error ? report.error.replace(/^Error: /, "") : "The trial did not record a passing check for both versions.",
    before || after ? coverage : undefined, firstFailure);
}
