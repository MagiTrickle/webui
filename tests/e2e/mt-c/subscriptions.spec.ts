import { expect, type Page, test } from "@playwright/test";

import { mockBackgroundApi } from "./fixtures/background-api";

type Subscription = {
  id: string;
  name: string;
  interface: string;
  enable: boolean;
  url: string;
  lastUpdate: number;
  interval: number;
  rules: { enable: boolean; id: string; rule: string; type: string }[];
};

const makeSubscription = (id: string, url: string, name = `Subscription ${id}`): Subscription => ({
  id,
  name,
  interface: "eth0",
  enable: true,
  url,
  lastUpdate: 1700000000,
  interval: 86400,
  rules: [{ enable: true, id: `${id.slice(0, 4)}aaaa`, rule: `${id}.example.com`, type: "domain" }],
});

async function setupSubscriptions(page: Page, data: Subscription[]) {
  await mockBackgroundApi(page);
  let subscriptions = structuredClone(data);
  let savedBody: { subscriptions: Subscription[] } | null = null;
  let syncBody: { url?: string } | null = null;

  await page.route("**/auth", async (route) => route.fulfill({ json: { enabled: false } }));
  await page.route("**/groups?with_rules=true", async (route) =>
    route.fulfill({ json: { groups: [] } }),
  );
  await page.route("**/interfaces", async (route) =>
    route.fulfill({ json: { interfaces: ["eth0", "wlan0"] } }),
  );
  await page.route("**/subscriptions", async (route) => {
    if (route.request().method() === "PUT") {
      savedBody = route.request().postDataJSON();
      subscriptions = structuredClone(savedBody?.subscriptions ?? []);
      await route.fulfill({ json: { status: "ok" } });
      return;
    }

    await route.fulfill({ json: { subscriptions } });
  });
  await page.route("**/subscriptions/*/sync", async (route) => {
    syncBody = route.request().postDataJSON();
    const id = route.request().url().split("/").at(-2);
    const subscription = subscriptions.find((item) => item.id === id);
    if (!subscription) {
      await route.fulfill({ status: 404, json: { error: "subscription not found" } });
      return;
    }

    subscription.url = syncBody?.url ?? subscription.url;
    subscription.rules = [
      { enable: true, id: "87654321", rule: "synced.example.com", type: "domain" },
    ];
    subscription.lastUpdate = 1800000000;

    await route.fulfill({
      json: {
        rules: subscription.rules,
        lastUpdate: subscription.lastUpdate,
        url: subscription.url,
      },
    });
  });

  await page.goto("/");
  await page.getByRole("tab", { name: "Subscriptions" }).click();
  await expect(page.locator(".subscription-panel")).toHaveCount(data.length);

  return {
    get savedBody() {
      return savedBody;
    },
    get syncBody() {
      return syncBody;
    },
  };
}

test.describe("Subscriptions", () => {
  test("edits an existing subscription URL and saves it", async ({ page }) => {
    const state = await setupSubscriptions(page, [
      makeSubscription("a1b2c3d4", "https://old.example/list.txt"),
    ]);

    const urlInput = page.locator(".subscription-url-input").first();
    await expect(urlInput).toHaveValue("https://old.example/list.txt");

    await urlInput.fill(" https://new.example/list.txt ");

    const saveButton = page.locator("#save-subscriptions");
    await expect(saveButton).not.toHaveClass(/inactive/);
    await saveButton.click();

    await expect(page.getByText("Saved")).toBeVisible();
    expect(state.savedBody?.subscriptions[0].url).toBe("https://new.example/list.txt");
  });

  test("prevents saving duplicate subscription URLs", async ({ page }) => {
    const state = await setupSubscriptions(page, [
      makeSubscription("a1b2c3d4", "https://one.example/list.txt", "One"),
      makeSubscription("b1c2d3e4", "https://two.example/list.txt", "Two"),
    ]);

    const urlInputs = page.locator(".subscription-url-input");
    await urlInputs.first().fill("https://two.example/list.txt");

    await expect(urlInputs.first()).toHaveClass(/invalid/);
    await expect(
      page.locator(".subscription-invalid-indicator .alert-indicator.error").first(),
    ).toBeVisible();
    await expect(urlInputs.first()).not.toHaveCSS("color", "rgb(248, 81, 73)");
    await expect(page.locator(".url-error")).toHaveCount(0);
    const save = page.locator("#save-subscriptions");
    await expect(save).toHaveAttribute("data-save-blocked");
    await save.click();
    await expect(urlInputs.first()).toBeFocused();
    expect(state.savedBody).toBeNull();
  });

  test("syncs with the edited unsaved subscription URL", async ({ page }) => {
    const state = await setupSubscriptions(page, [
      makeSubscription("a1b2c3d4", "https://old.example/list.txt"),
    ]);

    await page.locator(".subscription-panel [data-collapsible-trigger]").first().click();
    await expect(page.locator(".subscription-rule")).toContainText("a1b2c3d4.example.com");

    await page.locator(".subscription-url-input").first().fill(" https://new.example/list.txt ");
    await page.locator(".action.sync button").first().click();

    expect(state.syncBody?.url).toBe("https://new.example/list.txt");
    await expect(page.locator(".subscription-url-input").first()).toHaveValue(
      "https://new.example/list.txt",
    );
    await expect(page.locator("#save-subscriptions")).toHaveClass(/inactive/);
    await expect(page.locator(".subscription-rule")).toContainText("synced.example.com");
  });

  test("highlights matched text in subscription header and rule pattern", async ({ page }) => {
    const sub = makeSubscription("a1b2c3d4", "https://services.should.be.blocked.co", "Zeta List");
    sub.rules = [
      { enable: true, id: "11111111", rule: "first.example.com", type: "domain" },
      { enable: true, id: "22222222", rule: "mock.rule.8kfxjp.com", type: "domain" },
    ];
    await setupSubscriptions(page, [sub]);

    const panel = page.locator(".subscription-panel").first();
    const search = page.locator(".subscription-controls-search input:visible").first();
    await panel.locator("[data-collapsible-trigger]").click();

    await search.fill("zeta");
    await expect(
      panel.locator(".subscription-name-field .search-highlight-overlay mark"),
    ).toHaveText("Zeta");
    await expect(panel.locator(".subscription-rule mark")).toHaveCount(0);

    await search.fill("blocked");
    await expect(
      panel.locator(".subscription-url-field .search-highlight-overlay mark"),
    ).toHaveText("blocked");
    await expect(panel.locator(".subscription-rule mark")).toHaveCount(0);

    await search.fill("mock.rule.8kfxjp");
    await expect(panel.locator(".subscription-rule")).toHaveCount(1);
    await expect(panel.locator(".subscription-rule .pattern-value mark")).toHaveText(
      "mock.rule.8kfxjp",
    );
    await expect(panel.locator(".subscription-header mark")).toHaveCount(0);

    await search.fill("");
    await expect(panel.locator("mark")).toHaveCount(0);
  });
});
