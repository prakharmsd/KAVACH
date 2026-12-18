import { expect, test } from "@playwright/test";

test("documents every dashboard trial shortcut with a screenshot and pointer", async ({ page }) => {
  await page.goto("/guide#trial-shortcuts");
  const topic = page.locator("#trial-shortcuts");
  await expect(topic.getByRole("img", { name: "Dashboard trial shortcuts and bundled examples" })).toBeVisible();
  const names = ["Deployment smoke evidence", "View saved CLI trial", "Pick an upgrade", "Open upgrade demo", "Open regression demo"];
  for (const [index, name] of names.entries()) {
    const marker = topic.getByRole("button", { name: `${index + 1}. ${name}`, exact: true });
    await marker.click();
    await expect(marker).toHaveAttribute("aria-pressed", "true");
  }
});

test("opens each next-step explanation in the selected mode", async ({ page }) => {
  const targets = [
    ["Scan incomplete", "advisories"],
    ["Advisory remains after upgrade", "advisory-remains"],
    ["Regression detected", "sign-in-regression"],
    ["Ready for review", "verdict"],
  ];
  for (const [result, anchor] of targets) {
    for (const mode of ["Simple", "Technical"]) {
      await page.goto("/guide");
      const lookup = page.getByRole("region", { name: "What should I do next?" });
      const row = lookup.getByRole("row").filter({ hasText: result });
      await row.getByRole("link", { name: mode, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`mode=${mode.toLowerCase()}#${anchor}$`));
      await expect(page.getByRole("button", { name: mode, exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(`#${anchor}`)).toBeInViewport();
    }
  }
});

test("explains upgrade decisions, input files, and data handling in both modes", async ({ page }) => {
  await page.goto("/guide#decision");
  const decision = page.locator("#decision");
  await expect(decision.getByRole("heading", { name: "The build passes and an advisory remains" })).toBeVisible();
  await expect(decision.getByRole("heading", { name: "The advisory clears and sign-in breaks" })).toBeVisible();
  await expect(decision).toContainText("Hold this upgrade");
  await page.getByRole("button", { name: "Technical", exact: true }).click();
  await expect(decision).toContainText("exact installed version");
  await expect(page.locator("#files").getByRole("row").filter({ hasText: "deno.lock" })).toContainText("npm entries");
  await expect(page.locator("#privacy")).toContainText("package coordinates");
  await page.getByRole("searchbox").fill("deno.lock");
  await expect(page.locator("#files")).toBeVisible();
  await expect(decision).toBeHidden();
});

test("opens the guide, searches controls, and switches the explanation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Guide" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The KAVACH guide");
  const technical = page.getByRole("button", { name: "Technical", exact: true });
  await expect(async () => {
    await technical.click();
    await expect(technical).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass({ timeout: 8000 });
  await page.getByRole("searchbox").fill("offline archive");
  await expect(page.locator("#advisories")).toBeVisible();
  await expect(page.locator("#history")).toBeHidden();
  await expect(page.locator("#advisories")).toContainText("exact package/version");
  await page.getByRole("searchbox").fill("zz-no-match");
  await expect(page.getByText("No matching topics.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.locator("#history")).toBeVisible();
  await page.locator("#scan").getByRole("button", { name: "2. Select input" }).click();
  await expect(page.locator("#scan").getByRole("button", { name: "2. Select input" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("searchbox").fill("transitive");
  await expect(page.locator("#glossary")).toContainText("Direct and transitive dependencies");
  const footer = page.locator("footer.footer");
  await footer.locator("label.maker-credit").click();
  await expect(footer.getByRole("link", { name: /LinkedIn/ })).toBeVisible();
});

test("keeps the guide reachable and readable on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("link", { name: "Guide", exact: true }).click();
  await page.goto("/guide#verdict");
  await expect(page.getByRole("heading", { name: "Understand the upgrade verdict" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
