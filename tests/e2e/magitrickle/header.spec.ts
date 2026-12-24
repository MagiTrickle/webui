import { expect, test } from "@playwright/test";

test.describe("Header Settings", () => {
  test.beforeEach(async ({ page }) => {
    // Mock auth disabled to access layout directly
    await page.route("**/auth", async (route) => route.fulfill({ json: { enabled: false } }));
    await page.route("**/groups?with_rules=true", async (route) =>
      route.fulfill({ json: { groups: [] } }),
    );
    await page.route("**/interfaces", async (route) => route.fulfill({ json: { interfaces: [] } }));
    await page.route("**/system/update", async (route) =>
      route.fulfill({
        json: {
          installed_version: "0.9.3",
          installed_revision: 1,
          asset_suffix: "entware_aarch64-3.10_kn.ipk",
          can_install: true,
          reason: "",
        },
      }),
    );
    await page.route("**/system/update/status", async (route) =>
      route.fulfill({ json: { stage: "idle" } }),
    );
    await page.route("https://api.github.com/**", async (route) => route.fulfill({ json: [] }));
    await page.goto("/");
  });

  test("should display version", async ({ page }) => {
    const version = page.locator(".version .version-text");
    await expect(version).toBeVisible();
    await version.hover();
    await expect(page.locator(".version [data-tooltip-trigger], .version [title]")).toHaveCount(0);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(version).not.toHaveText("");
  });

  test("should rotate locale", async ({ page }) => {
    const localeBtn = page.locator(".locale button");

    // Get initial text (flag)
    const initialText = await localeBtn.textContent();

    // Click to rotate
    await localeBtn.click();

    // Verify text changed
    await expect(localeBtn).not.toHaveText(initialText || "");

    // Click again to rotate back (assuming 2 locales, or just rotate more)
    await localeBtn.click();
  });

  test("should open info dialog", async ({ page }) => {
    const infoBtn = page.locator(".info button");
    await expect(infoBtn).toBeVisible();

    await infoBtn.click();

    // Check dialog title
    const dialog = page.locator("[data-dialog-content]");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("About", { exact: true })).toBeVisible();

    // Check for some content
    await expect(dialog.locator("text=Official website")).toBeVisible();
    await expect(dialog.locator("text=Bug Tracker")).toBeVisible();

    // Close dialog
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  });
});
