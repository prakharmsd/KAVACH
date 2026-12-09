export const dependencyFileNames = new Set(["package-lock.json", "packages.lock.json", "composer.lock", "npm-shrinkwrap.json", "requirements.txt", "Cargo.lock", "go.sum"]);
const ignoredDirectories = new Set(["node_modules", "vendor", "target", "dist", "build", "venv", "__pycache__"]);

export function folderCandidates<T extends Pick<File, "name" | "webkitRelativePath">>(files: Iterable<T>): T[] {
  return Array.from(files).filter(file => {
    if (!dependencyFileNames.has(file.name)) return false;
    const directories = file.webkitRelativePath.split("/").slice(1, -1);
    return !directories.some(part => part.startsWith(".") || ignoredDirectories.has(part));
  }).sort((a, b) => a.webkitRelativePath.split("/").length - b.webkitRelativePath.split("/").length
    || a.webkitRelativePath.localeCompare(b.webkitRelativePath));
}
