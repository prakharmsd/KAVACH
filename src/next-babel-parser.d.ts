declare module "next/dist/compiled/babel/parser.js" {
  interface ParserNode {
    type: string;
    source?: unknown;
    argument?: unknown;
    literal?: unknown;
    arguments?: unknown[];
    callee?: unknown;
    name?: unknown;
    value?: unknown;
    body?: unknown;
    program?: unknown;
  }

  const parser: {
    parse(input: string, options: { sourceType: "unambiguous"; plugins: string[] }): ParserNode;
  };
  export default parser;
}
