import { describe, expect, it } from "vitest";
import { affectedVersion } from "../src/core/go-offline";
import { migrateUuid } from "../src/core/uuid-migration";
import { trialInput } from "../src/core/project-trial";

describe("offline Go and project upgrade proposals", () => {
  it("checks versions never queried and excludes the fixed boundary", () => {
    const affected = { ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "1.3.2" }] }] };
    expect(affectedVersion("v1.3.1", affected)).toBe(true);
    expect(affectedVersion("v1.3.2", affected)).toBe(false);
    expect(() => affectedVersion("v1.3.2", { ranges: [{ type: "GIT" }] })).toThrow();
  });
  it("proposes a uuid migration without replacing comments or other strings", () => {
    expect(migrateUuid("import makeId from 'uuid/v4';\n// uuid/v4\n")).toBe("import { v4 as makeId } from 'uuid';\n// uuid/v4\n");
  });
  it("accepts a direct dependency upgrade and rejects a downgrade", () => {
    const manifest = { name: "sample", dependencies: { uuid: "^3.0.0" } };
    const lock = { lockfileVersion: 3, packages: { "": manifest, "node_modules/uuid": { version: "3.4.0", resolved: "https://registry.npmjs.org/uuid/-/uuid-3.4.0.tgz" } } };
    expect(trialInput(manifest, lock, "uuid", "8.3.2").from).toBe("3.4.0");
    expect(() => trialInput(manifest, lock, "uuid", "3.1.0")).toThrow();
  });
});
