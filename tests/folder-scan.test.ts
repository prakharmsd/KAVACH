import { expect, it } from "vitest";
import { folderCandidates } from "../src/core/folder-scan";

it("retains the relative path of the single automatically selected lockfile", () => {
  const lock = {name:"package-lock.json", webkitRelativePath:"frontend/package-lock.json"};
  expect(folderCandidates([lock, { name:"index.ts", webkitRelativePath:"frontend/src/index.ts" }])).toEqual([lock]);
});

it("finds no scan input when the selected src folder only contains source files", () => {
  expect(folderCandidates([{ name: "index.ts", webkitRelativePath: "src/index.ts" }])).toEqual([]);
});

it("finds supported files in project and workspace folders, ignoring installed dependencies", () => {
  const paths = ["shop/web/package-lock.json", "shop/node_modules/lib/package-lock.json",
    "shop/package-lock.json", "shop/.git/example/go.sum", "shop/vendor/lib/composer.lock", "shop/src/app.ts", "shop/python/Pipfile.lock"];
  const files = paths.map(webkitRelativePath => ({ webkitRelativePath, name: webkitRelativePath.split("/").pop()! }));
  expect(folderCandidates(files).map(file => file.webkitRelativePath)).toEqual([paths[2], paths[6], paths[0]]);
  expect(folderCandidates([])).toEqual([]);
});
