import { it, expect, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import { renderToStaticMarkup } from "react-dom/server";
import { CompatibilityPanel } from "../app/compatibility-panel";

it("offers an explicitly approved trial on a fingerprinted npm scan", async () => {
  const html = renderToStaticMarkup(await CompatibilityPanel({ scan: { id:"example", verifiedInput:true, fileName:"package-lock.json", project:"shop", ecosystem:"npm" } }));
  expect(html).toContain("Run Docker trial");
  expect(html).toContain("Local project folder");
  expect(html).toContain("Available checks for this project");
  expect(html).toContain("Local Docker");
  expect(html).toContain("SvelteKit (Node adapter)");
  expect(html).toContain("Advisory scan available");
  expect(html).not.toContain("Verify locally without Docker");
});

it("explains the evidence missing from a saved scan without displaying another project's estimate", async () => {
  const html = renderToStaticMarkup(await CompatibilityPanel({ scan: { fileName: "package-lock.json", project: "shop", ecosystem: "npm" } }));
  expect(html).toContain("shop");
  expect(html).toContain("package-lock.json");
  expect(html).toContain("No upgrade was tested");
  expect(html).toContain("trial:project");
});
import { estimateCompatibility } from "../src/core/compatibility";
it("withholds estimates for sparse outcomes and reports the observed fraction for comparable upgrades", () => {
  expect(estimateCompatibility([true]).percent).toBeNull();
  expect(estimateCompatibility([...Array<boolean>(8).fill(true),false,false])).toMatchObject({percent:80,count:10});
});

import { compatibilityCopy } from "../src/core/compatibility-copy";
it("reports passing builds without deriving a compatibility percentage", () => {
  expect(compatibilityCopy({project:"frontend",name:"vite",to:"6.4.4",status:"project-builds-passed",
    checkScript:"build",testChecks:{passed:2,planned:2},compatibility:{count:20,intact:18,percent:90}}))
    .toMatchObject({headline:"Build passed before and after",basis:"A compatibility percentage requires project tests and comparable upgrade outcomes."});
});
it("shows trial evidence separately from the estimate, including older summaries", () => {
  const trial = {project:"shop",name:"uuid",from:"3.4.0",to:"8.3.2",status:"project-tests-passed",testChecks:{passed:2,planned:2},compatibility:{count:20,intact:17,percent:85}};
  expect(compatibilityCopy(trial)).toMatchObject({upgrade:"shop · uuid 3.4.0 → 8.3.2",headline:"85% estimated chance the project keeps working",tests:"Both project test runs passed."});
  expect(compatibilityCopy({...trial,from:undefined,compatibility:{count:0,intact:0,percent:null}})).toMatchObject({upgrade:"shop · uuid → 8.3.2",headline:"Estimate pending"});
});

it("shows counts immediately and an early rate after three outcomes and two passing checks", () => {
  const trial = {project:"shop",name:"uuid",to:"8.3.2",status:"project-tests-passed",testChecks:{passed:2,planned:2},compatibility:{count:1,intact:1,percent:null}};
  expect(compatibilityCopy(trial).basis).toContain("1 of 1");
  expect(estimateCompatibility([true,false]).percent).toBeNull();
  expect(estimateCompatibility([true,true,false]).percent).toBe(67);
  const prior = {...trial,compatibility:{count:3,intact:2,percent:null}};
  expect(compatibilityCopy(prior).headline).toBe("67% early success rate");
  expect(compatibilityCopy({...prior,testChecks:{passed:1,planned:2}}).headline).toBe("Estimate pending");
});

it("explains scan-only coverage without offering a dashboard trial", async () => {
  const html = renderToStaticMarkup(await CompatibilityPanel({
    scan: { id: "python", fileName: "uv.lock", project: "shop", ecosystem: "PyPI" },
  }));
  expect(html).toContain("Advisory scan available");
  expect(html).toContain("Live dashboard verification is unavailable for this scan");
  expect(html).not.toContain("Run an automated Docker trial");
  expect(html).not.toContain("Compare candidates");
});
