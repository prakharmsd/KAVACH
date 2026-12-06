import { it, expect } from "vitest";
import { estimateCompatibility } from "../src/core/compatibility";
it("withholds estimates for sparse outcomes and reports the observed fraction for comparable upgrades", () => {
  expect(estimateCompatibility([true]).percent).toBeNull();
  expect(estimateCompatibility([...Array<boolean>(8).fill(true),false,false])).toMatchObject({percent:80,count:10});
});
