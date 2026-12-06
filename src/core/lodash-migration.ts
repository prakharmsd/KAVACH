import parser from "next/dist/compiled/babel/parser.js";
interface Specifier {
  type: string;
  importKind?: string;
  imported?: {name: string; start: number; end: number};
  local: {start: number};
}
export function migrateLodash(source: string): string {
  const ast = parser.parse(source, {sourceType:"unambiguous", plugins:["typescript","jsx","importAttributes"]});
  const { body } = ast.program as {body: {type:string; importKind?:string; source?: {value:string}; specifiers:Specifier[]}[]};
  let output = source;
  const replacements = new Map([["contains", "includes"], ["compose", "flowRight"]]);
  for (const statement of [...body].reverse()) {
    if (statement.type !== "ImportDeclaration" || statement.source?.value !== "lodash" || statement.importKind === "type") continue;
    for (const spec of [...statement.specifiers].reverse()) {
      const id = spec.imported;
      if (!id || spec.type !== "ImportSpecifier" || spec.importKind === "type") continue;
      const replacement = replacements.get(id.name);
      if (!replacement) continue;
      const alias = spec.local.start === id.start ? " as " + id.name : "";
      output = output.slice(0,id.start) + replacement + alias + output.slice(id.end);
    }
  }
  return output;
}
