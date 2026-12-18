import parser from "next/dist/compiled/babel/parser.js";

interface ImportNode {
  type: string;
  importKind?: string;
  source?: { value: string };
  specifiers?: { type: string; local: { start: number; end: number; name: string } }[];
}

export function namedMigrationExport(name: string, fromMajor: number, toMajor: number): string | undefined {
  if (name === "minimatch" && fromMajor <= 5 && (toMajor === 9 || toMajor === 10 || toMajor === 11)) return "minimatch";
  if (name === "lru-cache" && [6, 7, 8].includes(fromMajor) && [9, 10, 11].includes(toMajor)) return "LRUCache";
  if (name === "mkdirp" && fromMajor === 1 && toMajor === 3) return "mkdirp";
  if (name === "rimraf" && fromMajor === 4 && (toMajor === 5 || toMajor === 6)) return "rimraf";
  if (name === "glob" && (fromMajor === 8 || fromMajor === 9) && toMajor === 10) return "glob";
  return undefined;
}

export function migrateDefaultImport(source: string, moduleName: string, exportName: string) {
  const ast = parser.parse(source, { sourceType: "unambiguous", plugins: ["typescript", "jsx", "importAttributes"] });
  const { body } = ast.program as { body: ImportNode[] };
  let output = source;
  for (const node of [...body].reverse()) {
    if (node.type !== "ImportDeclaration" || node.importKind === "type" || node.source?.value !== moduleName || node.specifiers?.length !== 1) continue;
    const spec = node.specifiers[0];
    if (spec.type !== "ImportDefaultSpecifier") continue;
    const { start, end, name } = spec.local;
    const binding = name === exportName ? name : exportName + " as " + name;
    output = output.slice(0, start) + "{ " + binding + " }" + output.slice(end);
  }
  return output;
}
