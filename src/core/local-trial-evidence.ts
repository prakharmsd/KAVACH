import path from "node:path";
import { readProjectFile } from "./project-check.ts";
import type { AdvisoryComparison } from "./upgrade-advisories.ts";

interface SignInPhase {
  phase: string;
  login: number;
  projects: number;
  visible: boolean;
  api?: number;
  build?: boolean;
}

export async function localTrialEvidence(folder: string) {
  const read = (name: string) => readProjectFile(path.join(folder, name), 256 * 1024).then(text => JSON.parse(text));
  try {
    const [signIn, comparison]: [{ phases: SignInPhase[]; sourceDigest?: string }, AdvisoryComparison] =
      await Promise.all([read("local-sign-in.json"), read("local-advisories.json")]);
    const before = signIn.phases.find(phase => phase.phase === "before");
    const after = signIn.phases.find(phase => phase.phase === "after");
    if (!before || !after) return undefined;
    return {
      comparison, sourceDigest: signIn.sourceDigest,
      checks: [
        ...(typeof before.build === "boolean" && typeof after.build === "boolean" ? [
          { name: "Production build", before: before.build ? "Passed" : "Failed", after: after.build ? "Passed" : "Failed" },
        ] : []),
        { name: "Administrator sign-in", before: before.login === 200 ? "Passed" : "Failed", after: after.login === 200 ? "Passed" : "Failed" },
        { name: "Project list API and visible seeded row", before: before.projects === 200 && before.visible ? "Passed" : "Failed",
          after: after.projects === 200 && after.visible ? "Passed" : "Failed" },
        ...(typeof before.api === "number" && typeof after.api === "number" ? [
          { name: "Authenticated project-list API", before: before.api === 200 ? "Passed" : "Failed", after: after.api === 200 ? "Passed" : "Failed" },
        ] : []),
      ],
    };
  } catch {
    return undefined;
  }
}
