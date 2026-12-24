import { expect, test, type Page } from "@playwright/test";

type Kind = "groups" | "subscriptions";

async function editor(page: Page, kind: Kind, priority: number, name = "Priority test") {
  let live = {
    id: "aabbccdd",
    name,
    interface: "eth0",
    color: "#ffffff",
    enable: true,
    priority,
    url: "https://example.com/list.txt",
    interval: 86400,
    lastUpdate: 1700000000,
    rules: [{ id: "aabbccde", enable: true, rule: "example.com", type: "namespace" }],
  };
  const requests: (typeof live)[] = [];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/auth")) return route.fulfill({ json: { enabled: false } });
    if (path.endsWith("/interfaces"))
      return route.fulfill({ json: { interfaces: [{ id: "eth0" }] } });
    if (path.endsWith("/sync"))
      return route.fulfill({ json: { rules: live.rules, lastUpdate: live.lastUpdate + 60 } });
    if (path.endsWith(`/${kind}`) && request.method() === "PUT") {
      live = request.postDataJSON()[kind][0];
      requests.push(live);
      return route.fulfill({ json: { status: "ok" } });
    }
    if (path.endsWith("/groups"))
      return route.fulfill({ json: { groups: kind === "groups" ? [live] : [] } });
    if (path.endsWith("/subscriptions"))
      return route.fulfill({ json: { subscriptions: kind === "subscriptions" ? [live] : [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto("/");
  const showTab = async () => {
    if (kind === "groups") return;
    const menuButton = page.locator(".mobile-dropdown-btn");
    await expect(menuButton).toBeAttached();
    if (await menuButton.isVisible()) await menuButton.click();
    await page.getByRole("tab", { name: "Subscriptions" }).click();
  };
  await showTab();
  const trigger = page.locator(".priority-trigger");
  await expect(trigger).toHaveCount(1);
  return {
    trigger,
    input: page.getByRole("spinbutton"),
    save: page.locator(kind === "groups" ? "#save-changes" : "#save-subscriptions"),
    requests,
    async reload() {
      await page.reload();
      await showTab();
    },
  };
}

for (const kind of ["groups", "subscriptions"] as const) {
  test(`${kind}: the priority is edited within its bounds and saved`, async ({ page }) => {
    const e = await editor(page, kind, 450);
    const decrease = page.getByRole("button", { name: "Decrease priority" });
    const increase = page.getByRole("button", { name: "Increase priority" });
    await expect(e.trigger).toHaveText("450");
    await e.trigger.click();
    for (const invalid of ["0", "1000", "1.5"]) {
      await e.input.fill(invalid);
      await expect(e.input).toHaveValue("450");
    }
    await e.input.fill("");
    await e.input.press("Tab");
    await expect(e.input).toHaveValue("450");

    await e.input.fill("1");
    await expect(decrease).toBeDisabled();
    await increase.click();
    await expect(e.input).toHaveValue("2");
    await e.input.fill("999");
    await expect(increase).toBeDisabled();
    await decrease.click();
    await expect(e.input).toHaveValue("998");
    await page.keyboard.press("Escape");
    await expect(e.trigger).toBeFocused();

    await e.save.click();
    await expect.poll(() => e.requests.length).toBe(1);
    expect(e.requests[0].priority).toBe(998);
    await e.reload();
    await expect(e.trigger).toHaveText("998");
  });

  test(`${kind}: the priority does not cover the panel actions on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const e = await editor(page, kind, 999, "A rather long name of the panel");
    const strip = (await e.trigger.boundingBox())!;
    const panel = kind === "groups" ? ".group" : ".subscription";
    const actions = page.locator(`${panel}-actions > *:visible`);
    expect(await actions.count()).toBeGreaterThan(2);
    for (const box of await actions.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().toJSON()),
    )) {
      expect(box.right).toBeLessThanOrEqual(strip.x);
    }
    expect(strip.x + strip.width).toBeLessThanOrEqual(320);
  });
}

test("a new group starts with the default priority", async ({ page }) => {
  await editor(page, "groups", 450);
  await page.locator('.groups-page [data-value="Add Group"] button').click();
  await expect(page.locator(".priority-trigger")).toHaveText(["300", "450"]);
});

test("syncing a subscription keeps its unsaved priority", async ({ page }) => {
  const e = await editor(page, "subscriptions", 200);
  await e.trigger.click();
  await e.input.fill("600");
  await page.keyboard.press("Escape");
  await page.locator('[data-value="Sync Subscription"] button').click();
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  await expect(e.trigger).toHaveText("600");
  await e.save.click();
  await expect.poll(() => e.requests.length).toBe(1);
  expect(e.requests[0].priority).toBe(600);
});
