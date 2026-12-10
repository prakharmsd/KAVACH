const { readFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { Script } = require("node:vm");

const workspace = readFileSync("workspace.cjs", "utf8");
new Script(workspace, { filename: "workspace.cjs" });
mkdirSync("dist", { recursive: true });
writeFileSync("dist/workspace.cjs", workspace);
