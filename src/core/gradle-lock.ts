import type { NpmLockedPackage } from "./npm-lock.ts";

export function parseGradleLock(text: string, limit: number) {
  const packages = new Map<string, NpmLockedPackage>();
  let rows = 0;
  let skipped = 0;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const row = line.trim();
    if (!row || row.startsWith("#") || /^empty=(?:[\w.-]+(?:,\s*[\w.-]+)*)?$/.test(row)) continue;
    if (++rows > limit) throw new Error("gradle.lockfile exceeds the package limit");
    const match = /^([\w.-]+):([\w.-]+):([\w.-]+)=[\w.-]+(?:,\s*[\w.-]+)*$/.exec(row);
    if (!match || /^(?:latest|release)$/i.test(match[3]) || /(?:^|[.-])snapshot$/i.test(match[3])) {
      skipped++;
      continue;
    }
    const [, group, artifact, version] = match;
    const name = group + ":" + artifact;
    const key = name + ":" + version;
    if (!packages.has(key)) packages.set(key, { name, version, ecosystem: "Maven", path: key });
  }
  return { packages: [...packages.values()], skipped };
}
