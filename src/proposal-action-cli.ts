import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { proposalActionArgs, proposalTarget, type ProposalPullRequest } from "./core/proposal-actions.ts";

const [action, repo, number, approval, ...extra] = process.argv.slice(2);
if (!repo || !number || extra.length || (action === "review" ? approval !== undefined :
  (action !== "auto-merge" && action !== "rollback") || !/^[a-f\d]{40}$/.test(approval ?? ""))) {
  throw new Error("Usage: npm run proposal:action -- review <owner/repo> <pr-number> | auto-merge <owner/repo> <pr-number> <reviewed-head-commit> | rollback <owner/repo> <pr-number> <reviewed-merge-commit>");
}
const target = proposalTarget(repo, number);
const exec = promisify(execFile);
const options = { windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 };
const view = await exec("gh", ["pr", "view", ...target,
  "--json", "url,title,headRefName,headRefOid,state,isDraft,isCrossRepository,mergeCommit"], options);
const pull = JSON.parse(view.stdout) as ProposalPullRequest;
if (action === "review") console.log(JSON.stringify(pull, null, 2));
else {
  const result = await exec("gh", proposalActionArgs(action as "auto-merge" | "rollback", repo, number, pull, approval), options);
  if (result.stdout.trim()) console.log(result.stdout.trim());
  if (result.stderr.trim()) console.log(result.stderr.trim());
}
