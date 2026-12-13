import { devices, expect, test } from "@playwright/test";

test.use({ ...devices["Pixel 7"], channel: "chrome", reducedMotion: "reduce" });

test("opens and dismisses the maker profile with touch", async ({ page }) => {
  await page.goto("/");
  const credit = page.locator("label.maker-credit");
  const toggle = page.getByRole("checkbox", { name: "Show Prakhar's profile links" });
  const preview = page.locator("#maker-profile-preview");
  await expect(preview).toBeHidden();
  await credit.tap();
  await expect(toggle).toBeChecked();
  await expect(preview.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", "https://github.com/prakharmsd");
  await expect(preview.getByRole("link", { name: /LinkedIn/ })).toBeVisible();
  await page.getByRole("heading", { level: 1 }).tap();
  await expect(toggle).not.toBeChecked();
  await expect(preview).toBeHidden();
});
