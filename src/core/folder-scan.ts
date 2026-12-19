const jsonFiles = new Set(["package-lock.json", "packages.lock.json", "composer.lock", "npm-shrinkwrap.json", "Pipfile.lock", "deno.lock"]);
export const pythonRequirementsNames = new Set(["requirements.txt", "requirements-dev.txt", "requirements-test.txt", "requirements-prod.txt", "requirements-ci.txt"]);
const textFiles = new Set([...pythonRequirementsNames, "pylock.toml", "poetry.lock", "uv.lock", "Cargo.lock", "go.sum",
  "Gemfile.lock", "gems.locked", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "gradle.lockfile", "buildscript-gradle.lockfile"]);
export const dependencyFileNames = new Set([...jsonFiles, ...textFiles, "bun.lockb"]);

export function isPylockFileName(fileName: string) {
  return /^pylock\.([^.\/\\\x00-\x1f]+\.)?toml$/.test(fileName);
}

export function dependencyFileContentType(fileName: string) {
  if (fileName === "bun.lockb") return "application/octet-stream";
  if (jsonFiles.has(fileName)) return "application/json";
  if (textFiles.has(fileName) || isPylockFileName(fileName)) return "text/plain";
  return undefined;
}
const ignoredDirectories = new Set(["node_modules", "vendor", "target", "dist", "build", "venv", "__pycache__"]);

export function folderCandidates<T extends Pick<File, "name" | "webkitRelativePath">>(files: Iterable<T>): T[] {
  return Array.from(files).filter(file => {
    if (!dependencyFileContentType(file.name)) return false;
    const directories = file.webkitRelativePath.split("/").slice(1, -1);
    return !directories.some(part => part.startsWith(".") || ignoredDirectories.has(part));
  }).sort((a, b) => a.webkitRelativePath.split("/").length - b.webkitRelativePath.split("/").length
    || a.webkitRelativePath.localeCompare(b.webkitRelativePath));
}
