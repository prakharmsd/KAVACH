import parser from "next/dist/compiled/babel/parser.js";

interface ImportStatement {
  type: string;
  importKind?: string;
  source?: { value: string; start: number; end: number };
  specifiers?: { type: string; local: { name: string; start: number; end: number } }[];
}

export function migrateUuid(source: string): string {
  const ast = parser.parse(source, { sourceType: "unambiguous", plugins: ["typescript", "jsx", "importAttributes"] });
  const { body } = ast.program as { body: ImportStatement[] };
  let output = source;
  for (const stmt of [...body].reverse()) {
    if (stmt.type !== "ImportDeclaration" || stmt.importKind === "type" || stmt.specifiers?.length !== 1 || !stmt.source) continue;
    const spec = stmt.specifiers[0];
    const version = /^uuid\/(v[1345])$/.exec(stmt.source.value)?.[1];
    if (!version || spec.type !== "ImportDefaultSpecifier") continue;
    output = output.slice(0, stmt.source.start + 1) + "uuid" + output.slice(stmt.source.end - 1);
    output = output.slice(0, spec.local.start) + "{ " + version + " as " + spec.local.name + " }" + output.slice(spec.local.end);
  }
  return output;
}
