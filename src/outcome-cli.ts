import path from "node:path";
import { readFile,writeFile } from "node:fs/promises";
const [id,result,...extra] = process.argv.slice(2);
if (!/^[0-9a-f-]{36}$/.test(id) || !["intact","regression"].includes(result) || extra.length) throw new Error("Usage: npm run trial:outcome -- <trial-id> intact|regression");
const dir=path.resolve("reports/project-trials",id);
const trial=JSON.parse(await readFile(path.join(dir,"report.json"),"utf8"));
if (trial.status !== "project-tests-passed" || !trial.cohort || !trial.target) throw new Error("Record observed outcomes for completed project-test trials only.");
await writeFile(path.join(dir,"outcome.json"),JSON.stringify({cohort:trial.cohort,target:trial.target,intact:result==="intact",recordedAt:new Date().toISOString()}),{flag:"wx"});
console.log("Recorded observed upgrade outcome",result);
