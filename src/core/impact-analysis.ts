import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import babelParser from "next/dist/compiled/babel/parser.js";
import type { AuditReport } from "./types.ts";

interface BabelNode {
  type: string;
  source?: unknown;
  argument?: unknown;
  literal?: unknown;
  moduleReference?: { type: string; expression?: unknown };
  quasis?: { value?: { cooked?: string | null } }[];
  expressions?: unknown[];
  arguments?: unknown[];
  callee?: unknown;
  object?: unknown;
  property?: unknown;
  computed?: boolean;
  name?: unknown;
  value?: unknown;
  body?: unknown;
  program?: unknown;
  importKind?: string;
  exportKind?: string;
  specifiers?: { importKind?: string; exportKind?: string }[];
}

export const IMPACT_ANALYSIS_LIMITS = {
  maxFiles: 5_000,
  maxFileBytes: 1_000_000,
  maxTotalBytes: 24_000_000,
} as const;

const SOURCE_EXTENSIONS = new Set([".cjs", ".cts", ".js", ".jsx", ".mjs", ".mts", ".ts", ".tsx"]);
const IGNORED_DIRECTORIES = new Set([
  ".git", ".next", ".turbo", ".vercel", "build", "coverage", "dist", "node_modules", "out", "vendor",
]);

export interface PackageSourceImpact {
  packageName: string;
  installedVersions: string[];
  advisoryIds: string[];
  referenceCount: number;
  sourceFiles: string[];
  entryTrace?: string[];
}

export interface SourceImpactAnalysis {
  schemaVersion: 1;
  generatedAt: string;
  target: { name: string };
  scan: {
    id: string;
    status: AuditReport["status"];
    dataSource?: string;
    vulnerablePackages: number;
  };
  analysisStatus: "complete" | "partial";
  sourceFilesAnalyzed: number;
  sourceBytesAnalyzed: number;
  sourceFilesSkipped: number;
  packages: PackageSourceImpact[];
  notes: string[];
  entry?: { file: string; status: "traced" | "unavailable" };
}

interface Usage { count: number; files: Set<string> }
interface FindingMetadata { installedVersions: Set<string>; advisoryIds: Set<string> }

function packageRoot(specifier: string): string | undefined {
  if (!specifier || specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("#")
    || specifier.startsWith("node:") || specifier.startsWith("file:")) return undefined;
  const segments = specifier.split("/");
  if (segments[0].startsWith("@")) return segments.length >= 2 ? `${segments[0]}/${segments[1]}` : undefined;
  return segments[0];
}

function sourcePackage(specifier: string): string | undefined {
  return packageRoot(specifier);
}

function moduleSpecifier(node: unknown): string | undefined {
  if (node === null || typeof node !== "object") return undefined;
  const literal = node as BabelNode;
  if (literal.type === "TemplateLiteral" && literal.expressions?.length === 0 && literal.quasis?.length === 1) {
    return literal.quasis[0].value?.cooked ?? undefined;
  }
  return (literal.type === "StringLiteral" || literal.type === "Literal") && typeof literal.value === "string"
    ? literal.value
    : undefined;
}

function collectReferences(source: BabelNode, targets: Set<string>, runtimeReference?: (specifier: string) => void): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (specifier: string | undefined, runtime = true) => {
    if (!specifier) return;
    if (runtime) runtimeReference?.(specifier);
    const name = sourcePackage(specifier);
    if (name && targets.has(name)) counts.set(name, (counts.get(name) ?? 0) + 1);
  };

  const visit = (node: unknown) => {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) { for (const child of node) visit(child); return; }
    const current = node as BabelNode;
    if (current.type === "ImportDeclaration" || current.type === "ExportNamedDeclaration" || current.type === "ExportAllDeclaration") {
      const allTypeSpecifiers = current.specifiers?.length &&
        current.specifiers.every(specifier => specifier.importKind === "type" || specifier.exportKind === "type");
      add(moduleSpecifier(current.source), current.importKind !== "type" && current.exportKind !== "type" && !allTypeSpecifiers);
    } else if (current.type === "ImportExpression") {
      add(moduleSpecifier(current.source));
    } else if (current.type === "TSImportEqualsDeclaration" && current.moduleReference?.type === "TSExternalModuleReference") {
      add(moduleSpecifier(current.moduleReference.expression), current.importKind !== "type");
    } else if (current.type === "TSImportType") {
      const argument = current.argument;
      if (argument !== null && typeof argument === "object") add(moduleSpecifier((argument as BabelNode).literal ?? argument), false);
    } else if (current.type === "CallExpression" && Array.isArray(current.arguments)) {
      const args = current.arguments;
      const callee = current.callee;
      if (args.length > 0 && callee !== null && typeof callee === "object") {
        const calleeNode = callee as BabelNode;
        const object = calleeNode.object as BabelNode | undefined;
        const property = calleeNode.property as BabelNode | undefined;
        const requireResolve = calleeNode.type === "MemberExpression" && !calleeNode.computed && object?.type === "Identifier" &&
          object.name === "require" && property?.type === "Identifier" && property.name === "resolve";
        if (calleeNode.type === "Import" || requireResolve || (calleeNode.type === "Identifier" && calleeNode.name === "require" && args.length === 1)) {
          add(moduleSpecifier(args[0]), !requireResolve);
        }
      }
    }
    for (const value of Object.values(current)) visit(value);
  };

  visit(source);
  return counts;
}

/** Parse source text only. It does not load modules, evaluate code, or follow symlinks. */
export async function analyzeVulnerablePackageImports(
  projectPath: string,
  report: AuditReport,
  scanId: string,
  entryPoint?: string,
): Promise<SourceImpactAnalysis> {
  const root = path.resolve(projectPath);
  const targetName = path.basename(root) || report.target.name;
  const findings = new Map<string, FindingMetadata>();
  for (const finding of report.findings) {
    const metadata = findings.get(finding.package.name) ?? { installedVersions: new Set(), advisoryIds: new Set() };
    metadata.installedVersions.add(finding.package.version);
    for (const vulnerability of finding.vulnerabilities) metadata.advisoryIds.add(vulnerability.id);
    findings.set(finding.package.name, metadata);
  }

  const targets = new Set(findings.keys());
  const usage = new Map<string, Usage>([...targets].map((name) => [name, { count: 0, files: new Set() }]));
  const graph = new Map<string, { local: Set<string>; packages: Set<string> }>();
  const notes = [
    "Matches direct static import, re-export, require, and literal dynamic-import references in JS/TS source.",
    "A matching import does not prove vulnerable code is reachable; no match does not prove the package is unused.",
    "Computed imports, runtime/plugin loading, package aliases, generated code, and unsupported source formats may be missed.",
    "Source was parsed locally; KAVACH did not run project code or send source files to advisory providers.",
  ];
  let sourceFilesAnalyzed = 0;
  let sourceBytesAnalyzed = 0;
  let sourceFilesSkipped = 0;
  let complete = true;
  let limitReached = false;

  async function walk(directory: string): Promise<void> {
    if (limitReached) return;
    let entries: Dirent<string>[];
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      complete = false;
      notes.push(`Could not read source directory ${path.relative(root, directory) || "."}.`);
      return;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!entry.name.startsWith(".") && !IGNORED_DIRECTORIES.has(entry.name)) await walk(path.join(directory, entry.name));
        if (limitReached) return;
        continue;
      }
      if (entry.isSymbolicLink()) {
        complete = false;
        sourceFilesSkipped += 1;
        continue;
      }
      if (!entry.isFile() || !SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;

      if (sourceFilesAnalyzed + sourceFilesSkipped >= IMPACT_ANALYSIS_LIMITS.maxFiles) {
        complete = false;
        limitReached = true;
        notes.push(`Source scan stopped at the ${IMPACT_ANALYSIS_LIMITS.maxFiles} file limit.`);
        return;
      }

      const filePath = path.join(directory, entry.name);
      let fileBytes: number;
      try { fileBytes = (await stat(filePath)).size; }
      catch { sourceFilesSkipped += 1; complete = false; continue; }
      if (fileBytes > IMPACT_ANALYSIS_LIMITS.maxFileBytes
        || sourceBytesAnalyzed + fileBytes > IMPACT_ANALYSIS_LIMITS.maxTotalBytes) {
        sourceFilesSkipped += 1;
        complete = false;
        if (sourceBytesAnalyzed + fileBytes > IMPACT_ANALYSIS_LIMITS.maxTotalBytes) {
          limitReached = true;
          notes.push(`Source scan stopped at the ${IMPACT_ANALYSIS_LIMITS.maxTotalBytes} byte total limit.`);
          return;
        }
        continue;
      }

      let text: string;
      try { text = await readFile(filePath, "utf8"); }
      catch { sourceFilesSkipped += 1; complete = false; continue; }
      let source: BabelNode;
      try {
        source = babelParser.parse(text, { sourceType: "unambiguous", plugins: ["typescript", "jsx", "importAttributes"] });
      } catch {
        sourceFilesSkipped += 1;
        sourceBytesAnalyzed += fileBytes;
        complete = false;
        continue;
      }

      sourceFilesAnalyzed += 1;
      sourceBytesAnalyzed += fileBytes;
      const relativePath = path.relative(root, filePath).split(path.sep).join("/");
      const links = { local: new Set<string>(), packages: new Set<string>() };
      if (entryPoint) graph.set(relativePath, links);
      for (const [packageName, count] of collectReferences(source, targets, entryPoint ? specifier => {
        if (specifier.startsWith("./") || specifier.startsWith("../")) links.local.add(specifier);
        const name = sourcePackage(specifier);
        if (name && targets.has(name)) links.packages.add(name);
      } : undefined)) {
        const item = usage.get(packageName);
        if (!item) continue;
        item.count += count;
        item.files.add(relativePath);
      }
    }
  }

  await walk(root);
  const entryFile = entryPoint && path.posix.normalize(entryPoint.replaceAll("\\", "/"));
  const traces = new Map<string, string[]>();
  const entryStatus = entryFile ? graph.has(entryFile) ? "traced" : "unavailable" : undefined;
  if (entryFile && entryStatus === "traced") {
    const queue = [entryFile];
    const previous = new Map<string, string | undefined>([[entryFile, undefined]]);
    for (const file of queue) {
      const links = graph.get(file)!;
      for (const name of links.packages) {
        if (traces.has(name)) continue;
        const trace = [];
        for (let step: string | undefined = file; step; step = previous.get(step)) trace.push(step);
        traces.set(name, trace.reverse());
      }
      for (const specifier of links.local) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
        const mapped = base.replace(/\.(?:js|jsx|mjs|cjs)$/, extension => extension === ".js" ? ".ts" : extension.replace("j", "t"));
        const tsx = base.endsWith(".js") ? base.slice(0, -3) + ".tsx" : base;
        const next = [base, mapped, tsx, ...[...SOURCE_EXTENSIONS].flatMap(ext => [base + ext, base + "/index" + ext])]
          .find(candidate => graph.has(candidate));
        if (next && !previous.has(next)) { previous.set(next, file); queue.push(next); }
      }
    }
    notes.push("Entry traces follow inspected relative runtime import paths. Conditional paths can still appear, and this does not prove vulnerable code executes.");
  }
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    target: { name: targetName },
    scan: {
      id: scanId,
      status: report.status,
      dataSource: report.dataSource,
      vulnerablePackages: report.vulnerablePackages,
    },
    analysisStatus: complete ? "complete" : "partial",
    sourceFilesAnalyzed,
    sourceBytesAnalyzed,
    sourceFilesSkipped,
    ...(entryFile && entryStatus ? { entry: { file: entryFile, status: entryStatus } } : {}),
    packages: [...findings.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([packageName, metadata]) => {
      const foundUsage = usage.get(packageName)!;
      return {
        packageName,
        installedVersions: [...metadata.installedVersions].sort(),
        advisoryIds: [...metadata.advisoryIds].sort(),
        referenceCount: foundUsage.count,
        sourceFiles: [...foundUsage.files].sort(),
        ...(traces.has(packageName) ? { entryTrace: traces.get(packageName) } : {}),
      };
    }),
    notes,
  };
}
