import path from "node:path";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { reviewDigest, publishReviewed, type Review, type Api } from "./core/draft-publication.ts";

const [action,id,repo,base,approval,...extra] = process.argv.slice(2);
if (!["review","publish"].includes(action) || !/^[0-9a-f-]{36}$/.test(id) || !/^[\w.-]+\/[\w.-]+$/.test(repo)
  || repo.split("/").some(s=>s==="." || s==="..") || !base || extra.length || (action==="publish" ? !approval : !!approval))
  throw new Error("Usage: npm run draft:pr -- review <trial-id> <owner/repo> <base> | publish <trial-id> <owner/repo> <base> <review-digest>");
const api: Api = async (endpoint,body) => {
  const headers: Record<string,string> = {accept:"application/vnd.github+json","content-type":"application/json"};
  if (process.env.GH_TOKEN) headers.authorization = "Bearer " + process.env.GH_TOKEN;
  const response = await fetch("https://api.github.com"+endpoint,{method:body ? "POST":"GET",headers,body:body ? JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error("GitHub " + response.status + " " + endpoint);
  return response.json();
};
const dir = path.resolve("reports/project-trials",id);
const report = JSON.parse(await readFile(path.join(dir,"report.json"),"utf8"));
if (!["dependency-checks-passed","project-tests-passed"].includes(report.status)) throw new Error("Choose a completed upgrade trial");
const ref = await api("/repos/"+repo+"/git/ref/heads/"+encodeURIComponent(base)) as {object:{sha:string}};
const commit = await api("/repos/"+repo+"/git/commits/"+ref.object.sha) as {tree:{sha:string}};
const listing = await api("/repos/"+repo+"/git/trees/"+commit.tree.sha+"?recursive=1") as {truncated:boolean;tree:{path:string;type:string;mode:string;sha:string}[]};
if (listing.truncated) throw new Error("Base file listing is incomplete");
const review: Review = {repo,base,commit:ref.object.sha,tree:commit.tree.sha,summary:"Upgrade "+report.name+" to "+report.to,files:[]};
for (const raw of report.changes as string[]) {
  const file = raw.replaceAll("\\","/");
  if (file.split("/").some(part=>!part || part.startsWith(".") || part.includes(":")) || !/\.(json|[cm]?[jt]sx?)$/.test(file)) throw new Error("Unsupported proposal path");
  const prior = await readFile(path.join(dir,"before",file));
  const remote = listing.tree.find(r=>r.path===file);
  const sha = createHash("sha1").update("blob "+prior.length+"\0").update(prior).digest("hex");
  if (remote?.sha !== sha || (remote.mode!=="100644" && remote.mode!=="100755")) throw new Error("Base differs at "+file);
  const content = await readFile(path.join(dir,"after",file),"utf8");
  review.files.push({path:file,mode:remote.mode,content});
  if (action==="review") console.log("\n"+file+" BEFORE\n"+prior.toString()+"\nAFTER\n"+content);
}
if (!review.files.length) throw new Error("Empty proposal");
if (action==="review") console.log(repo,base,ref.object.sha,review.summary,"\nReview digest:",reviewDigest(review));
else console.log(await publishReviewed(api,review,approval));
