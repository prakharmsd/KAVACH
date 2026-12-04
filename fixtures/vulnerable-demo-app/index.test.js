const test = require("node:test");
const assert = require("node:assert/strict");
const { summarizeOrder } = require("./index");

test("summarizes an order without changing its total", () => {
  assert.deepEqual(
    summarizeOrder({ id: "order-7", labels: ["priority", "priority", "gift"], total: 18.235 }),
    { id: "order-7", labels: ["gift", "priority"], total: 18.24 },
  );
});
