import { devices, expect, test } from "@playwright/test";

test.use({ ...devices["Pixel 7"], channel: "chrome" });

test("opens and dismisses the maker profile with touch", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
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

test("plays the reactor before showing profile links on touch", async ({ page }) => {
  await page.goto("/");
  const credit = page.locator("label.maker-credit");
  const ignition = page.locator(".maker-ignition");
  const preview = page.locator("#maker-profile-preview");
  await credit.tap();
  await expect(ignition).toBeVisible();
  await expect(preview).toBeHidden();
  await expect(preview.getByRole("link", { name: /GitHub/ })).toBeVisible();
  await expect(ignition).toBeHidden();
  await page.getByRole("heading", { level: 1 }).tap();
  await expect(preview).toBeHidden();
});

test("recognizes a touch when the click omits its pointer type", async ({ page }) => {
  await page.goto("/");
  const credit = page.locator("label.maker-credit");
  await credit.dispatchEvent("click", { bubbles: true, cancelable: true, pointerType: "", detail: 1 });
  await expect(page.locator(".maker-ignition")).toBeVisible();
  await expect(page.locator("#maker-profile-preview").getByRole("link", { name: /GitHub/ })).toBeVisible();
});
