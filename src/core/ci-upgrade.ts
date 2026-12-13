import semver from "semver";

export const browserSmokeStep = "Browser smoke check";
export const browserOutcomeStep = "Confirm browser check outcome";
export const dependencyTreeStep = "Verify installed dependency tree";
export const apiOutcomeStep = "Required API check";
export type CiFramework = "vite" | "next" | "sveltekit" | "astro";
export const requiredScriptSteps = { test: "Required npm test", typecheck: "Required npm typecheck", lint: "Required npm lint" } as const;

export function requiredCiChecks(scripts?: string, apiPath?: string) {
  return [...Object.entries(requiredScriptSteps).filter(([name]) => scripts?.split(",").includes(name)).map(([, label]) => label),
    ...(apiPath ? [apiOutcomeStep] : [])];
}

export function ciInputs(input: Record<string, unknown>) {
  const { repo, ref, project, name, to, page, ready, click, expected, checkTitle, scripts, apiPath, apiExpected, framework, workspace } = input;
  if (workspace !== undefined && (typeof workspace !== "string" || workspace.length > 200 ||
    !workspace.split("/").every(part => /^[a-z\d_-][a-z\d_.-]*$/i.test(part) && part.toLowerCase() !== "node_modules"))) return null;
  if (framework !== undefined && framework !== "vite" && framework !== "next" && framework !== "sveltekit" && framework !== "astro") return null;
  const frameworkOption: { framework?: CiFramework } = framework ? { framework } : {};
  if ((scripts !== undefined && (typeof scripts !== "string" || scripts.split(",").some(script => !Object.hasOwn(requiredScriptSteps, script)))) ||
    (apiPath !== undefined && (typeof apiPath !== "string" || apiPath.length > 200 || !/^\/(?!\/)[^\\\s#]*$/.test(apiPath))) ||
    (apiExpected !== undefined && (!apiPath || typeof apiExpected !== "string" || apiExpected.length > 160 || /[\u0000-\u001f\u007f]/.test(apiExpected)))) return null;
  if (input.approved !== true || typeof repo !== "string" || !/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repo)
    || typeof ref !== "string" || !/^[a-z\d][a-z\d._/-]{0,199}$/i.test(ref)
    || typeof project !== "string" || (project !== "." && !project.split("/").every(segment => /^[a-z\d_-][a-z\d_.-]*$/i.test(segment)))
    || typeof name !== "string" || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)
    || typeof to !== "string" || semver.valid(to) !== to
    || typeof page !== "string" || !/^\/(?!\/)[^\\\u0000-\u001f]*$/.test(page)
    || typeof ready !== "string" || !ready.trim() || typeof click !== "string" || typeof expected !== "string"
    || Boolean(click.trim()) !== Boolean(expected.trim())
    || (checkTitle !== undefined && (typeof checkTitle !== "string" || !checkTitle.trim() || checkTitle.length > 80 || /[\u0000-\u001f\u007f]/.test(checkTitle)))) return null;
  return { repo, ref, project, name, to, page, ready: ready.trim(), click: click.trim(), expected: expected.trim(),
    ...(typeof checkTitle === "string" ? { checkTitle: checkTitle.trim() } : {}),
    ...(typeof scripts === "string" ? { scripts: [...new Set(scripts.split(","))].sort().join(",") } : {}),
    ...(typeof apiPath === "string" ? { apiPath, apiExpected: typeof apiExpected === "string" ? apiExpected : "" } : {}),
    ...frameworkOption,
    ...(typeof workspace === "string" ? { workspace } : {}),
  };
}

export function ciChecks(jobs: { name: string; steps?: { name: string; conclusion: string | null }[] }[]) {
  return jobs.flatMap(job => ["baseline", "upgrade"].includes(job.name) ? (job.steps ?? [])
    .filter(step => ["Verify scanned lockfile", "Install dependencies", "Upload installed lockfile", "Build frontend", browserSmokeStep,
      browserOutcomeStep, dependencyTreeStep, apiOutcomeStep, ...Object.values(requiredScriptSteps)].includes(step.name))
    .map(step => ({ phase: job.name, check: step.name, result: step.conclusion ?? "pending" })) : []);
}

export type CiRun = NonNullable<ReturnType<typeof ciInputs>> & { id: number; findingPath?: string };
export type CiProjectSettings = Pick<CiRun, "repo" | "ref" | "project" | "page" | "ready" | "click" | "expected" | "checkTitle" | "scripts" | "apiPath" | "apiExpected" | "framework" | "workspace">;
export type CiRunRecord = CiRun & {
  recordedAt: number;
  previous: (CiRun & { recordedAt: number })[];
};

export function ciAttemptUrl(repo: string, id: number, attempt: number) {
  if (!/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repo) || !Number.isSafeInteger(id) || id < 1 ||
    !Number.isSafeInteger(attempt) || attempt < 1) return undefined;
  return `https://github.com/${repo}/actions/runs/${id}/attempts/${attempt}`;
}
export interface CiStatus {
  status: string;
  conclusion: string | null;
  runAttempt?: number;
  commit?: string;
  createdAt?: string;
  completedAt?: string;
  jobs?: ReturnType<typeof ciProgress>;
  checks: ReturnType<typeof ciChecks>;
}

export function browserCheckResult(status: CiStatus | undefined, phase: "baseline" | "upgrade") {
  const outcome = status?.checks.find(item => item.phase === phase && item.check === browserOutcomeStep);
  const smoke = status?.checks.find(item => item.phase === phase && item.check === browserSmokeStep);
  if (smoke?.result !== "success") return status?.status === "completed" ? "Unverified" : "Pending";
  if (outcome?.result === "success" || (!outcome && !status?.checks.some(item => item.check === browserOutcomeStep))) return "Passed";
  if (outcome?.result === "failure") return "Failed";
  return status?.status === "completed" ? "Unverified" : "Pending";
}

export function ciCheckLabel(step: string, title?: string) {
  if (step === browserOutcomeStep) return title ?? "Browser check result";
  return step === browserSmokeStep && title ? "Browser run" : step;
}

export function ciProgress(jobs: {
  name: string;
  status: string;
  steps?: { name: string; status?: string; conclusion: string | null }[];
}[]) {
  return jobs.filter(job => job.name === "baseline" || job.name === "upgrade").map(job => ({
    phase: job.name,
    status: job.status,
    activeStep: job.steps?.find(step => step.status === "in_progress")?.name,
  }));
}

export function ciDuration(start: string | undefined, finish: string | undefined, now: number) {
  if (!start) return null;
  const elapsed = (finish ? Date.parse(finish) : now) - Date.parse(start);
  if (!Number.isFinite(elapsed)) return null;
  const seconds = Math.max(0, Math.floor(elapsed / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

export function githubCliError(error: unknown, dispatch = false) {
  const failure = error as { code?: string; stderr?: string; message?: string; killed?: boolean } | null;
  if (failure?.code === "ENOENT") return "GitHub CLI is required to start and read CI trials. Install gh and restart KAVACH.";
  const details = [failure?.stderr, failure?.message].join(" ");
  if (/(?:gh auth login|HTTP 401|not logged|bad credentials|authentication required)/i.test(details)) {
    return "GitHub CLI needs you to sign in. Run gh auth login, then start KAVACH from that terminal.";
  }
  if (/HTTP 403|resource not accessible/i.test(details)) return "GitHub denied access. Check that your GitHub CLI account can access this repository and run its Actions workflows.";
  if (/HTTP 404/i.test(details)) return dispatch
    ? "GitHub could not find the repository or KAVACH workflow. Check repository access and that .github/workflows/kavach-frontend.yml exists on the default branch and selected ref."
    : "GitHub could not find this trial. Check that the run still exists and your account can access it.";
  if (/no ref found|HTTP 422/i.test(details)) return "GitHub rejected the trial request. Check the branch or tag and use the workflow file that matches this KAVACH version.";
  if (failure?.killed || /timed out|ECONN|network is unreachable/i.test(details)) return "KAVACH could not reach GitHub in time. Check your connection and retry.";
  return "Could not contact GitHub Actions. Check gh auth status and the repository settings, then retry.";
}
