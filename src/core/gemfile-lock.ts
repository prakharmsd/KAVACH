import type { NpmLockedPackage } from "./npm-lock.ts";

const sections = new Set(["GEM", "PLATFORMS", "DEPENDENCIES", "RUBY VERSION", "BUNDLED WITH", "CHECKSUMS"]);
const gemVersion = /^\d+(?:\.[a-z0-9]+)*$/i;

export function parseGemfileLock(text: string, maxPackages: number): NpmLockedPackage[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const platforms = new Set<string>();
  let inPlatforms = false;
  for (const line of lines) {
    if (/^\S/.test(line)) inPlatforms = line === "PLATFORMS";
    if (inPlatforms && /^  \S+$/.test(line)) platforms.add(line.trim());
  }
  const packages = new Map<string, NpmLockedPackage>();
  let section = "";
  let registry = false;
  let specs = false;
  let entries = 0;
  for (const line of lines) {
    if (line.trim() === "") continue;
    if (/^\S/.test(line)) {
      if (!sections.has(line)) throw new Error("Gemfile.lock contains an unsupported source or section");
      if (line === "GEM" && registry) throw new Error("Gemfile.lock requires one public RubyGems source");
      section = line;
      continue;
    }
    if (section !== "GEM") continue;
    if (line.startsWith("  remote: ")) {
      if (registry || !/^  remote: https:\/\/rubygems\.org\/?$/.test(line)) throw new Error("Gemfile.lock requires one public RubyGems source");
      registry = true;
      continue;
    }
    if (line === "  specs:" && registry && !specs) { specs = true; continue; }
    if (specs && /^ {6}\S/.test(line)) continue; // Dependency requirements belong to the preceding exact spec.
    const match = specs && /^ {4}([a-z0-9_.-]+) \(([^() ]+)\)$/i.exec(line);
    if (!match) throw new Error("Gemfile.lock contains an invalid resolved gem entry");
    if (++entries > maxPackages) throw new Error(`Gemfile.lock exceeds the package limit of ${maxPackages}`);
    const [, name, pin] = match;
    const separator = pin.indexOf("-");
    const version = separator < 0 ? pin : pin.slice(0, separator);
    if (!gemVersion.test(version) || (separator >= 0 && !platforms.has(pin.slice(separator + 1)))) {
      throw new Error("Gemfile.lock contains an unsupported gem version or platform");
    }
    packages.set(`${name}\u0000${version}`, { name, version, ecosystem: "RubyGems", path: `GEM/${name}@${version}` });
  }
  if (!packages.size) throw new Error("Gemfile.lock contains no public RubyGems pins");
  return [...packages.values()];
}
