declare module "semver" {
  const semver: {
    valid(version: string): string | null;
    validRange(range: string): string | null;
    satisfies(version: string, range: string): boolean;
    major(version: string): number;
    compare(left: string, right: string): number;
  };

  export default semver;
}
