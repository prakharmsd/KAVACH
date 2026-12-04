const _ = require("lodash");

function summarizeOrder(order) {
  return {
    id: order.id,
    labels: _.uniq(order.labels ?? []).sort(),
    total: _.round(order.total, 2),
  };
}

module.exports = { summarizeOrder };
