import { expect, test, type Locator } from "@playwright/test";

import { product } from "../../../webui.config";

async function expectInlineSelects(line: Locator) {
  for (const field of [".update-interval", ".update-fetch"]) {
    const select = line.locator(field).locator("[data-select-trigger]");
    await select.hover();
    const metrics = await select.evaluate((button, field) => {
      const label = button.closest(field)!.querySelector(".interval-label")!;
      const value = button.querySelector(".selected-value")!;
      const font = (element: Element) => {
        const { fontWeight, fontSize, fontFamily } = getComputedStyle(element);
        return `${fontWeight} ${fontSize} ${fontFamily}`;
      };
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = font(label);
      const space = context.measureText(" ").width;
      const range = document.createRange();
      range.selectNodeContents(label);
      const end = range.getBoundingClientRect().right;
      range.selectNodeContents(value);
      const gap = range.getBoundingClientRect().left - end;

      const box = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const outline = parseFloat(style.outlineWidth);
      const outset = Math.max(0, outline + parseFloat(style.outlineOffset));
      const clipped = [".update-line", ".subscription-url"].filter((selector) => {
        const parent = button.closest(selector)!;
        const { overflowX, overflowY } = getComputedStyle(parent);
        const bounds = parent.getBoundingClientRect();
        return (
          (overflowX !== "visible" &&
            (box.left - outset < bounds.left || box.right + outset > bounds.right)) ||
          (overflowY !== "visible" &&
            (box.top - outset < bounds.top || box.bottom + outset > bounds.bottom))
        );
      });
      return { label: font(label), value: font(value), gap, space, outline, clipped };
    }, field);
    expect(metrics.value, field).toBe(metrics.label);
    expect(Math.abs(metrics.gap - metrics.space), field).toBeLessThanOrEqual(1);
    expect(metrics.outline, field).toBeGreaterThan(0);
    expect(metrics.clipped, field).toEqual([]);
  }
}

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
  await expectInlineSelects(line);

  await page.setViewportSize({ width: 390, height: 844 });
  await expectInlineSelects(line);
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
