import babelParser from "next/dist/compiled/babel/parser.js";

interface AstNode {
  type: string;
  [key: string]: unknown;
}

export interface FixtureTestProposal {
  id: string;
  functionName: string;
  title: string;
  rationale: string;
  staticEvidence: string[];
  reviewPrompt: string;
}

export interface FixtureTestProposalReport {
  schemaVersion: 1;
  generatedAt: string;
  target: { name: "vulnerable-demo-app"; sourceFile: "index.js" };
  functions: Array<{ name: string; exported: boolean }>;
  proposals: FixtureTestProposal[];
  execution: { sourceExecuted: false; generatedTestsExecuted: false; fixtureModified: false };
  warnings: string[];
}

function isNode(value: unknown): value is AstNode {
  return value !== null && typeof value === "object" && !Array.isArray(value) && typeof (value as AstNode).type === "string";
}

function children(node: AstNode): AstNode[] {
  return Object.values(node).flatMap((value) => {
    if (Array.isArray(value)) return value.filter(isNode);
    return isNode(value) ? [value] : [];
  });
}

function walk(root: AstNode, visit: (node: AstNode) => void): void {
  visit(root);
  for (const child of children(root)) walk(child, visit);
}

function identifier(node: unknown): string | undefined {
  return isNode(node) && node.type === "Identifier" && typeof node.name === "string" ? node.name : undefined;
}

function memberName(node: unknown): string | undefined {
  if (!isNode(node) || node.type !== "MemberExpression") return undefined;
  return identifier(node.property);
}

function exportedNames(program: AstNode): Set<string> {
  const names = new Set<string>();
  walk(program, (node) => {
    if (node.type !== "AssignmentExpression" || !isNode(node.left) || !isNode(node.right)) return;
    const left = node.left;
    if (left.type !== "MemberExpression" || identifier(left.object) !== "module" || memberName(left) !== "exports") return;
    if (node.right.type !== "ObjectExpression" || !Array.isArray(node.right.properties)) return;
    for (const property of node.right.properties) {
      if (!isNode(property) || property.type !== "ObjectProperty") continue;
      const key = identifier(property.key);
      const value = identifier(property.value);
      if (key && value && key === value) names.add(value);
    }
  });
  return names;
}

function proposal(functionName: string, id: string, title: string, rationale: string, evidence: string[]): FixtureTestProposal {
  return {
    id,
    functionName,
    title,
    rationale,
    staticEvidence: evidence,
    reviewPrompt: "Confirm the expected output with the project maintainer before turning this idea into a test.",
  };
}

function proposalsFor(name: string, fn: AstNode): FixtureTestProposal[] {
  const nodes: AstNode[] = [];
  walk(fn, (node) => nodes.push(node));
  const hasIdentifier = (id: string) => nodes.some((node) => node.type === "Identifier" && node.name === id);
  const hasCall = (method: string, object?: string) => nodes.some((node) => {
    if (node.type !== "CallExpression" || !isNode(node.callee)) return false;
    return memberName(node.callee) === method && (object === undefined || identifier(node.callee.object) === object);
  });
  const proposals: FixtureTestProposal[] = [];
  if (hasIdentifier("id")) proposals.push(proposal(name, "preserve-id", "Preserve the order identifier", "The returned object reads an id field from its input.", ["Identifier access: order.id"]));
  if (hasCall("uniq", "_") && hasCall("sort")) {
    proposals.push(proposal(name, "unique-sorted-labels", "Deduplicate and sort labels", "The returned labels pass through a uniqueness operation and then sort.", ["Calls: _.uniq(...) and .sort()"]));
  }
  if (nodes.some((node) => node.type === "LogicalExpression" && node.operator === "??") && hasIdentifier("labels")) {
    proposals.push(proposal(name, "missing-labels", "Handle missing labels", "A nullish fallback is applied while reading labels.", ["Nullish coalescing: order.labels ?? []"]));
  }
  if (hasCall("round", "_") && nodes.some((node) => {
    if (node.type !== "CallExpression" || !isNode(node.callee) || memberName(node.callee) !== "round") return false;
    return Array.isArray(node.arguments) && node.arguments.some((argument) => isNode(argument) && argument.type === "NumericLiteral" && argument.value === 2);
  })) {
    proposals.push(proposal(name, "round-total", "Round the total to two decimal places", "A rounding helper is called with a precision argument of two.", ["Call: _.round(order.total, 2)"]));
  }
  return proposals;
}

/** Analyze the controlled fixture source as syntax only; never loads or evaluates it. */
export function buildFixtureTestProposals(sourceText: string): FixtureTestProposalReport {
  let program: AstNode;
  try {
    program = babelParser.parse(sourceText, { sourceType: "unambiguous", plugins: ["jsx"] }) as unknown as AstNode;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown parser error";
    throw new Error(`Could not parse fixture source: ${message}`);
  }

  const exports = exportedNames(program);
  const functionNodes: AstNode[] = [];
  walk(program, (node) => {
    if (node.type === "FunctionDeclaration" && identifier(node.id)) functionNodes.push(node);
  });
  const functions = functionNodes.map((node) => ({ name: identifier(node.id)!, exported: exports.has(identifier(node.id)!) }));
  const proposals = functionNodes.flatMap((node) => proposalsFor(identifier(node.id)!, node));

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    target: { name: "vulnerable-demo-app", sourceFile: "index.js" },
    functions,
    proposals,
    execution: { sourceExecuted: false, generatedTestsExecuted: false, fixtureModified: false },
    warnings: [
      "These are draft test ideas inferred from source syntax; review each expected behavior before use.",
      "KAVACH parsed the controlled fixture source only. It did not execute source or generated tests and did not modify fixture files.",
      "Static pattern matching can miss behavior or suggest cases that do not match product requirements.",
    ],
  };
}
