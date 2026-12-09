export interface ProposalPullRequest {
  headRefName: string;
  headRefOid: string;
  state: string;
  isDraft: boolean;
  isCrossRepository: boolean;
  mergeCommit: { oid: string } | null;
}

export function proposalTarget(repo: string, number: string) {
  if (!/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repo) || repo.endsWith("/.") || repo.endsWith("/..") || !/^[1-9]\d{0,11}$/.test(number)) {
    throw new Error("Choose a GitHub owner/repository and pull request number.");
  }
  return [number, "--repo", `github.com/${repo}`];
}

export function proposalActionArgs(action: "auto-merge" | "rollback", repo: string, number: string, pr: ProposalPullRequest, approval: string) {
  const target = proposalTarget(repo, number);
  if (pr.isCrossRepository || !/^kavach\/upgrade-[a-f\d]{16}$/.test(pr.headRefName)) {
    throw new Error("Choose a KAVACH upgrade pull request from this repository.");
  }
  if (action === "auto-merge" && (pr.state !== "OPEN" || pr.isDraft)) throw new Error("Choose an open pull request marked ready for review. Drafts are ineligible.");
  if (action === "rollback" && pr.state !== "MERGED") throw new Error("Choose a merged KAVACH upgrade to propose a rollback.");
  const expected = action === "auto-merge" ? pr.headRefOid : pr.mergeCommit?.oid;
  if (!/^[a-f\d]{40}$/.test(approval) || approval !== expected) throw new Error("The approved commit does not match the reviewed pull request.");
  return action === "auto-merge"
    ? ["pr", "merge", ...target, "--auto", "--squash", "--match-head-commit", approval]
    : ["pr", "revert", ...target, "--draft"];
}
