declare module "@yarnpkg/lockfile" {
  export function parse(text: string): { type: string; object: Record<string, unknown> };
}
