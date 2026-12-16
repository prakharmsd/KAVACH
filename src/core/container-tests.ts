import { readdir, readFile, lstat } from "node:fs/promises";
import path from "node:path";
import type { CheckScript } from "./project-check.ts";

type Docker = (args: string[], input?: string, label?: string) => string;
type Snapshot = Record<string, string | { base64: string }>;
const buildAssets = /\.(?:astro|svelte|vue|html|css|scss|sass|less|svg|png|jpe?g|gif|webp|ico|avif|woff2?|ttf|otf)$/i;
const integrationAssets = /\.(?:sql|graphql|gql)$/i;

export async function collectTestFiles(root: string, script: CheckScript = "test") {
  const files: Snapshot = Object.create(null);
  let entries = 0, bytes = 0;
  async function walk(dir: string) {
    for (const item of await readdir(dir, { withFileTypes:true })) {
      if (++entries > 20000) throw new Error("Test snapshot file limit exceeded");
      if (item.name.startsWith(".") || ["node_modules","reports","dist","coverage","build"].includes(item.name)) continue;
      const file = path.join(dir,item.name);
      if (item.isDirectory()) await walk(file);
      const asset = (script === "build" && buildAssets.test(item.name)) || integrationAssets.test(item.name);
      if (!item.isFile() || (!asset && !/\.(?:[cm]?[jt]sx?|json)$/.test(item.name))) continue;
      const rel = path.relative(root,file).split(path.sep).join("/");
      if (["package-lock.json","package.json"].includes(rel)) continue;
      const { size } = await lstat(file);
      bytes += size;
      if (size > 1024*1024 || bytes > 24*1024*1024) throw new Error("Test snapshot size limit exceeded");
      files[rel] = asset ? { base64: await readFile(file, "base64") } : await readFile(file, "utf8");
    }
  }
  await walk(root);
  return files;
}

const unpack = `const fs=require("node:fs"),path=require("node:path");
for(const [file,body] of Object.entries(JSON.parse(fs.readFileSync(0,"utf8")))){
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof body==="string"?body:Buffer.from(body.base64,"base64"));
}`;

// Each phase has a fresh filesystem. Project sources enter only after disconnection.
export function testPhase(docker: Docker, phase: string, id: string, manifest: string, lock: string, files: Snapshot, script: CheckScript = "test",
  workspace = "", manifests: Record<string, string> = {}) {
  try {
    // The project script may invoke npm binaries stored on this disposable filesystem.
    docker(["run","--detach","--name",id,"--network","bridge","--read-only","--user","1000:1000","--cap-drop=ALL","--security-opt=no-new-privileges","--pids-limit=128","--memory=1g","--cpus=1","--tmpfs","/tmp:rw,exec,nosuid,nodev,size=768m","-w","/tmp","-e","HOME=/tmp","node:24-bookworm-slim","sleep","600"]);
    const exec = ["exec","-i",id];
    docker([...exec,"node","-e",unpack], JSON.stringify({...manifests,"package.json":manifest,"package-lock.json":lock}));
    docker([...exec,"npm","ci","--ignore-scripts","--no-audit","--no-fund"], undefined, phase + " dependency install");
    docker(["network","disconnect","bridge",id]);
    docker([...exec,"node","-e",unpack], JSON.stringify(files));
    const command = script === "test" ? ["test"] : ["run", script];
    docker([...exec,"npm","--ignore-scripts", ...(workspace ? ["--workspace=./" + workspace] : []), ...command], undefined, phase + " npm " + command.join(" "));
  } finally { docker(["rm","-f",id]); }
}
