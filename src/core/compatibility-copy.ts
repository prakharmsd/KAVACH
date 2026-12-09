import { minimumOutcomes, observedPercent } from "./compatibility.ts";
import type { CheckScript } from "./project-check.ts";

export interface CompatibilitySummary {
  project: string; name: string; from?: string; to: string; status: string;
  checkScript?: CheckScript;
  testChecks: {passed:number; planned:number};
  compatibility: {count:number; intact:number; percent:number | null};
}

export function compatibilityCopy(trial: CompatibilitySummary) {
  const upgrade = trial.project + " · " + trial.name + (trial.from ? " " + trial.from : "") + " → " + trial.to;
  if (trial.checkScript && trial.checkScript !== "test") {
    const { passed, planned } = trial.testChecks;
    const [label, plural] = { build: ["Build", "builds"], typecheck: ["Type check", "type checks"], lint: ["Lint check", "lint checks"] }[trial.checkScript];
    return {
      upgrade,
      headline: trial.status === `project-${trial.checkScript}s-passed` ? `${label} passed before and after` : `${label} verification incomplete`,
      basis: "A compatibility percentage requires project tests and comparable upgrade outcomes.",
      tests: `${passed} of ${planned} planned ${plural} passed.`,
    };
  }
  const { count, intact } = trial.compatibility;
  const percent = observedPercent(intact, count);
  const history = count ? intact + " of " + count + " comparable upgrades were marked intact." : "No comparable outcomes recorded.";
  const { passed, planned } = trial.testChecks;
  const ready = trial.status === "project-tests-passed" && planned === 2 && passed === 2 && percent !== null;
  return {
    upgrade,
    headline: ready ? percent + (count < 10 ? "% early success rate" : "% estimated chance the project keeps working") : "Estimate pending",
    basis: ready ? history : history + " A percentage requires " + minimumOutcomes + " outcomes and both test runs to pass.",
    tests: passed === 2 && planned === 2 ? "Both project test runs passed."
      : passed + " of " + planned + " planned project test runs passed."
  };
}
