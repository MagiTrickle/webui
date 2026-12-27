import { expect, test } from "@playwright/test";

import { mockStoppedJournal } from "./fixtures/stopped-journal";
import { GroupsPage } from "./pages/GroupsPage";

test.describe("Header Settings", () => {
  test.beforeEach(async ({ page }) => {
    // Mock auth disabled to access layout directly
    await page.route("**/auth", async (route) => route.fulfill({ json: { enabled: false } }));
    await page.route("**/groups?with_rules=true", async (route) =>
      route.fulfill({ json: { groups: [] } }),
    );
    await page.route("**/subscriptions", (route) => route.fulfill({ json: { subscriptions: [] } }));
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
    await mockStoppedJournal(page);
    await page.goto("/");
  });

  test("the toolbar stays in place between Groups and Subscriptions", async ({ page }) => {
    const tabs = page.getByRole("tablist", { name: "Routing" });
    const toolbar = page.locator(".page-controls:visible");
    const geometry = () =>
      toolbar.evaluate((el) =>
        [el, ...el.querySelectorAll(".page-controls-actions button")].map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );

    await expect(tabs.getByRole("tab")).toHaveText(["Groups", "Subscriptions"]);
    await expect(toolbar.getByRole("button")).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1280, 571, 570, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const groups = await geometry();
      const [, save] = groups;
      expect(await toolbar.locator(".search-container").boundingBox()).toMatchObject({
        y: save.y,
        height: save.height,
      });
      for (const name of ["Subscriptions", "Groups"]) {
        await tabs.getByRole("tab", { name, exact: true }).click();
        await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
        expect(await geometry(), `${name} at ${width}px`).toEqual(groups);
      }
    }
  });

  test("mobile Routing keeps a group draft and the selected editor across Settings", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const writes: unknown[] = [];
    await page.route("**/groups?save=true", (route) => {
      writes.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: "ok" } });
    });
    const groups = new GroupsPage(page);
    await groups.createGroup();
    await groups.setGroupName(0, "Mobile");
    await groups.setRulePattern(0, 0, "mobile.example.org");
    await expect(groups.saveButton).toBeEnabled();

    const tabs = page.getByRole("tablist", { name: "Routing" });
    const subscriptions = tabs.getByRole("tab", { name: "Subscriptions" });
    await subscriptions.click();
    await expect(subscriptions).toHaveAttribute("aria-selected", "true");
    const nav = page.getByRole("navigation");
    const menu = nav.locator(".mobile-dropdown-btn");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.click();
    await expect(nav.getByRole("tab")).toHaveText(["Routing", "Settings"]);
    await nav.getByRole("tab", { name: "Settings" }).click();
    await expect(page.getByRole("region", { name: "DNS queries" })).toBeVisible();
    await page.keyboard.press("Control+s");

    await menu.click();
    await nav.getByRole("tab", { name: "Routing" }).click();
    await expect(subscriptions).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#save-subscriptions")).toBeEnabled();
    expect(writes).toHaveLength(0);
    await page.keyboard.press("Control+s");
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({
      groups: [{ name: "Mobile", rules: [{ rule: "mobile.example.org" }] }],
    });
    await tabs.getByRole("tab", { name: "Groups" }).click();
    await expect(page.locator("input.group-name")).toHaveValue("Mobile");
    await expect(groups.saveButton).toBeDisabled();
  });

  for (const width of [1280, 390]) {
    test(
      `Config actions stay available while recording slides in and out at ${width}px`,
      { tag: "@entware_kn" },
      async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.route("**/keenetic/policies", (route) =>
          route.fulfill({ json: { policies: [] } }),
        );
        await page.route("**/keenetic/policy", (route) =>
          route.fulfill({ json: { settings: { enabled: false, mode: "include", policy_id: "" } } }),
        );
        await page.route("**/keenetic/token", (route) =>
          route.fulfill({ json: { configured: false } }),
        );
        const menu = page.locator(".mobile-dropdown-btn");
        const actions = page.locator(".page-controls-actions:visible");
        await expect(menu).toBeAttached();
        if (await menu.isVisible()) await menu.click();
        await page.getByRole("tab", { name: "Settings", exact: true }).click();
        const tabs = page.getByRole("tablist", { name: "Settings" });
        const keenetic = tabs.getByRole("tab", { name: "Keenetic" });
        const dns = tabs.getByRole("tab", { name: "DNS queries" });
        await expect(keenetic).toHaveAttribute("aria-selected", "true");
        const save = actions.getByRole("button", { name: "Save Changes" });
        const importConfig = actions.getByRole("button", { name: "Import Config" });
        const exportConfig = actions.getByRole("button", { name: "Export Config" });
        await expect(save).toBeVisible();
        await expect(importConfig).toBeEnabled();
        await expect(exportConfig).toBeEnabled();
        await exportConfig.hover();
        const position = await exportConfig.boundingBox();
        await dns.click();
        const record = actions.getByRole("button", { name: "Start recording" });
        await record.hover();
        await expect.poll(() => record.boundingBox()).toEqual(position);
        await expect(save).toBeHidden();
        await expect(importConfig).toBeVisible();
        await expect(exportConfig).toBeVisible();
        await page.evaluate(() => {
          document.addEventListener("transitionrun", (event) => {
            const target = event.target;
            if (
              target instanceof HTMLElement &&
              event.propertyName === "width" &&
              target.parentElement?.classList.contains("page-controls-actions")
            ) {
              target.dataset.sliding = "true";
            }
          });
        });
        await keenetic.click();
        const sliding = actions.locator('[data-sliding="true"]');
        await expect(sliding).toHaveCount(1);
        await expect(actions.getByRole("button")).toHaveCount(3);
        await expect(record).toBeHidden();
        await expect(save).toBeVisible();
        await expect(importConfig).toBeVisible();
        await expect.poll(() => exportConfig.boundingBox()).toEqual(position);

        await sliding.evaluateAll((items) =>
          items.forEach((item) => item.removeAttribute("data-sliding")),
        );
        await dns.click();
        await expect(sliding).toHaveCount(1);
        await expect.poll(() => record.boundingBox()).toEqual(position);
        await expect(importConfig).toBeVisible();
        await expect(exportConfig).toBeVisible();
      },
    );
  }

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
