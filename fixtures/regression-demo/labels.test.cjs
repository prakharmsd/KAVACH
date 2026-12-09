const assert = require("node:assert/strict");
const test = require("node:test");
const lodash = require("lodash");

test("the project picker can list saved project labels", () => {
  const projects = [{ label: "Landing page" }, { label: "Reporting app" }];
  assert.deepEqual(lodash.pluck(projects, "label"), ["Landing page", "Reporting app"]);
});
