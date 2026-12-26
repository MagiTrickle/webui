import { expect, test } from "@playwright/test";

import { product } from "../../../webui.config";

test("subscription download stays beside the schedule and offers direct access on mobile", async ({
  page,
}) => {
  const subscription = {
    id: "10000001",
    name: "Media",
    url: "https://example.org/media.txt",
    interface: "eth0",
    fetchInterface: "",
    priority: 100,
    enable: true,
    interval: 86400,
    lastUpdate: 1700000000,
    rules: [],
  };
  const fixtures: Record<string, unknown> = {
    "/auth": { enabled: false },
    "/groups": { groups: [] },
    "/profiles": { profiles: [] },
    "/system/interfaces": {
      interfaces: [
        { id: "eth0", name: "WAN" },
        { id: "system" },
        { id: "vpn+1" },
        { id: "blackhole" },
      ],
    },
    "/system/update": { installed_version: "test", can_install: false },
    "/system/update/status": { stage: "idle" },
    "/subscriptions": {
      subscriptions: [
        subscription,
        {
          ...subscription,
          id: "10000002",
          name: "Work",
          url: "https://example.org/work.txt",
          fetchInterface: "wg9",
        },
      ],
    },
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    return route.fulfill({ json: fixtures[path] ?? {} });
  });
  await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));
  await page.addInitScript(() => localStorage.setItem("locale", JSON.stringify({ value: "ru" })));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page
    .getByRole("tablist", { name: "Маршрутизация" })
    .getByRole("tab", { name: "Подписки" })
    .click();

  const lines = page.locator(".subscription-panel .update-line");
  const line = lines.first();
  const download = line.locator(".update-fetch");
  const button = download.getByRole("button", { name: "Загружать через", exact: true });
  await expect(download).toContainText(/через\s*напрямую/);
  await expect(button).toHaveText("напрямую");
  const missing = lines.nth(1).locator(".subscription-fetch-interface");
  await expect(missing).toHaveClass(/missing/);
  await expect(missing).toHaveText("wg9");

  await page.evaluate(() => document.fonts.ready);
  const centers = await line
    .locator(".update-text, .update-interval, .update-fetch")
    .evaluateAll((items) =>
      items.map((item) => {
        const box = item.getBoundingClientRect();
        return box.y + box.height / 2;
      }),
    );
  expect(centers).toHaveLength(3);
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect(download).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await button.click();
  const option = (name: string) => page.getByRole("option", { name, exact: true });
  await expect(option("напрямую")).toBeVisible();
  await expect(option("blackhole")).toHaveCount(0);
  // The C downloader accepts a narrower set of device names.
  await expect(option("vpn+1")).toHaveCount(product === "mt-c" ? 0 : 1);
  await option("system").click();
  await expect(button).toHaveText("system");
  await button.click();
  await option("напрямую").click();
  await expect(button).toHaveText("напрямую");
});
