import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { HistoricalEstimate } from "../app/historical-estimate";

it("keeps the historical estimate and its evidence inside a closed Advanced disclosure", () => {
  const markup = renderToStaticMarkup(createElement(HistoricalEstimate, {
    headline: "75% early success rate", basis: "3 of 4 comparable upgrades were marked intact.",
  }));
  expect(markup).toBe("<details><summary>Advanced</summary><h3>Historical compatibility estimate</h3><p><strong>75% early success rate</strong></p><p>3 of 4 comparable upgrades were marked intact.</p><p>Earlier outcomes come from the same project or workspace, dependency, major-version transition, and test command. Each exact version pair counts once. A recorded regression takes precedence when a pair has multiple outcomes.</p></details>");
});
