import { createHash } from "node:crypto";
export interface Review {
  repo: string; base: string; commit: string; tree: string; summary: string;
  files: { path: string; mode: "100644" | "100755"; content: string }[];
}
export type Api = (endpoint: string, body?: unknown) => Promise<unknown>;
export function reviewDigest(review: Review) {
  return createHash("sha256").update(JSON.stringify(review)).digest("hex");
}
export async function publishReviewed(api: Api, review: Review, approval: string) {
  if (approval !== reviewDigest(review)) throw new Error("The review digest changed. Review the current proposal.");
  const root = "/repos/" + review.repo;
  const branch = "kavach/upgrade-" + approval.slice(0,16);
  const tip = await api(root + "/git/ref/heads/" + encodeURIComponent(review.base)) as {object:{sha:string}};
  if (tip.object.sha !== review.commit) throw new Error("Base branch moved. Review again.");
  const tree = await api(root + "/git/trees", {base_tree:review.tree, tree:review.files.map(f => ({...f,type:"blob"}))}) as {sha:string};
  const matches = await api(root + "/git/matching-refs/heads/" + branch) as {ref:string;object:{sha:string}}[];
  const existing = matches.find(r=>r.ref === "refs/heads/" + branch);
  if (existing) {
    const commit = await api(root + "/git/commits/" + existing.object.sha) as {tree:{sha:string};parents:{sha:string}[]};
    if (commit.tree.sha !== tree.sha || commit.parents.length !== 1 || commit.parents[0].sha !== review.commit) throw new Error("Draft branch has changed. Review it on GitHub.");
  } else {
    const commit = await api(root + "/git/commits",{message:review.summary,tree:tree.sha,parents:[review.commit]}) as {sha:string};
    await api(root + "/git/refs",{ref:"refs/heads/" + branch,sha:commit.sha});
  }
  const pulls = await api(root + "/pulls?state=all&base="+encodeURIComponent(review.base)+"&head="+encodeURIComponent(review.repo.split("/")[0]+":"+branch)) as {html_url:string}[];
  if (pulls.length) return pulls[0].html_url;
  const pr = await api(root + "/pulls",{base:review.base,head:branch,title:review.summary,body:"KAVACH dependency upgrade proposal. Review the diff and repository CI before merging.",draft:true}) as {html_url:string};
  return pr.html_url;
}
