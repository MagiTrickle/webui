import { expect, type Locator, type Page, test as base } from "@playwright/test";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { openMobileNavigation } from "./fixtures/navigation";

const frame = (event: string, data: unknown) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

// Keep enough real table content below the section boundary to scroll past it.
const test = base.extend<{ dnsUrl: string }>({
  dnsUrl: async ({}, use) => {
    const clients = new Set<ServerResponse>();
    const server = createServer((req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      if (req.method === "OPTIONS") {
        res.writeHead(204).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const queries = Array.from({ length: 40 }, (_, i) => ({
        id: i + 1,
        time_ms: 1000 * (i + 1),
        client: "192.168.1.10",
        domain: `host${i}.example`,
        qtype: 1,
        protocol: "udp",
      }));
      res.write(frame("snapshot_begin", { capacity: 1000, count: 40, through: 40 }));
      for (let offset = 0; offset < queries.length; offset += 32)
        res.write(frame("snapshot_chunk", { offset, queries: queries.slice(offset, offset + 32) }));
      res.write(frame("snapshot_end", { through: 40 }));
      clients.add(res);
      res.on("close", () => clients.delete(res));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    } finally {
      for (const client of clients) client.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
});

async function setup(page: Page, dnsUrl: string, language: "en" | "ru") {
  await page.addInitScript(
    (value) => localStorage.setItem("locale", JSON.stringify({ value })),
    language,
  );
  const writes: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "").replace(/\/$/, "");
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }
    if (request.method() !== "GET") writes.push(path);
    if (path === "/system/dns/stream") {
      await route.continue({ url: `${dnsUrl}${path}` });
      return;
    }
    const fixtures: Record<string, unknown> = {
      "/auth": { enabled: false },
      "/groups": { groups: [] },
      "/subscriptions": { subscriptions: [] },
      "/hosts/groups": { groups: [] },
      "/hosts/subscriptions": { subscriptions: [] },
      "/profiles": {
        profiles: Array.from({ length: 6 }, (_, i) => ({
          id: `profile${i}`,
          name: `VPN ${i + 1}`,
          interfaces: ["tun0"],
          on_unavailable: "blackhole",
        })),
      },
      "/system/interfaces": { interfaces: [{ id: "blackhole" }, { id: "tun0" }] },
      "/system/update/status": { stage: "idle" },
      "/keenetic/policy": {
        settings: { enabled: false, policy_id: "", mode: "include" },
        runtime: { state: "disabled" },
      },
      "/keenetic/policies": { policies: [] },
    };
    await route.fulfill({ json: fixtures[path] ?? {} });
  });
  await page.goto("/");
  await openMobileNavigation(page);
  await page
    .getByRole("tab", { name: language === "ru" ? "Настройки" : "Settings", exact: true })
    .click();
  return writes;
}

for (const language of ["ru", "en"] as const) {
  test(
    `Routing, Hosts and DNS keep their shared actions aligned (${language})`,
    { tag: process.env.VITE_ENTWARE_KN === "1" ? "@entware_kn" : [] },
    async ({ page, dnsUrl }) => {
      const ru = language === "ru";
      await page.emulateMedia({ reducedMotion: "reduce" });
      await setup(page, dnsUrl, language);
      await page.getByRole("tab", { name: /DNS/ }).click();
      await page.evaluate(() => document.fonts.ready);
      const controls = page.locator(".page-controls:visible");
      async function measure(count: number) {
        const buttons = controls.locator(".page-controls-actions").getByRole("button");
        await expect(buttons).toHaveCount(count);
        const positions = [];
        for (const width of [320, 390, 540, 570, 571, 700, 701, 1024, 1280, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => new Promise(requestAnimationFrame));
          positions.push(
            await buttons.evaluateAll((nodes) =>
              nodes.map((node) => {
                const { x, y, width, height } = node.getBoundingClientRect();
                return [x, y, width, height];
              }),
            ),
          );
        }
        return positions;
      }
      await expect(page.locator("#save-settings")).toBeHidden();
      const dnsActions = await measure(3);
      await page.getByRole("tab", { name: ru ? "Адреса доменов" : "Domain addresses" }).click();
      await page.getByRole("tab", { name: ru ? "Подписки" : "Subscriptions", exact: true }).click();
      await expect(
        page
          .locator(".hosts-content:visible")
          .getByText(ru ? /Добавьте новую подписку/ : /Add a new subscription/),
      ).toBeVisible();
      const hostsActions = await measure(4);
      expect(hostsActions.map((row) => row.slice(1))).toEqual(dnsActions);
      await page.getByRole("tab", { name: ru ? "Маршрутизация" : "Routing", exact: true }).click();
      expect(await measure(4)).toEqual(hostsActions);
    },
  );
}

for (const width of [320, 390, 1280]) {
  for (const language of ["en", "ru"] as const) {
    test(`settings tabs move actions together (${width}px, ${language})`, async ({
      page,
      dnsUrl,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      if (language === "ru") await page.emulateMedia({ reducedMotion: "reduce" });
      const writes = await setup(page, dnsUrl, language);
      const toolbar = page.locator(".settings-toolbar");
      await expect(toolbar.getByRole("heading")).toHaveCount(0);
      const profiles = language === "ru" ? "Профили" : "Profiles";
      const dns = language === "ru" ? "DNS-запросы" : "DNS queries";
      const logs = language === "ru" ? "Логи" : "Logs";
      const labels = [
        profiles,
        ...(process.env.VITE_ENTWARE_KN === "1" ? ["Keenetic"] : []),
        dns,
        logs,
        profiles,
      ];
      const name = page
        .getByPlaceholder(language === "ru" ? "Название профиля" : "Profile name", { exact: true })
        .first();
      await name.fill("Unsaved header regression");
      const save = page.locator("#save-settings");
      const saveNode = await save.elementHandle();
      const actions = toolbar.locator(".page-controls-actions");
      const positions = await actions.getByRole("button").evaluateAll((nodes) =>
        nodes.slice(0, 3).map((node) => {
          const { x, y } = node.getBoundingClientRect();
          return { x, y };
        }),
      );
      const shift = await toolbar
        .locator(".context-add")
        .evaluate(
          (node) =>
            node.getBoundingClientRect().width +
            parseFloat(getComputedStyle(node.parentElement!).gap),
        );
      const initialHeight = (await toolbar.boundingBox())!.height;
      const panelGaps: number[] = [];
      for (const label of labels) {
        await page.getByRole("tab", { name: label, exact: true }).click();
        await expect(page.getByRole("tab", { name: label, exact: true })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        const hiddenCount = label === logs ? 2 : label === dns ? 1 : 0;
        const hasContextAction = label === profiles || label === dns || label === logs;
        const buttons = actions.getByRole("button");
        await expect(buttons).toHaveCount((hasContextAction ? 4 : 3) - hiddenCount);
        if (hiddenCount) {
          await expect(save).toBeHidden();
          await page.keyboard.press("Control+s");
        } else {
          await expect(save).toBeEnabled();
          await expect(save).toBeInViewport();
        }
        const offset = hasContextAction ? 0 : shift;
        const expected = positions.slice(hiddenCount);
        await expect
          .poll(async () =>
            Math.abs((await buttons.first().boundingBox())!.x - expected[0].x - offset),
          )
          .toBeLessThan(1);
        const current = await buttons.evaluateAll((nodes) =>
          nodes.slice(0, 3).map((node) => {
            const { x, y } = node.getBoundingClientRect();
            return { x, y };
          }),
        );
        expected.forEach((position, i) => {
          expect(Math.abs(current[i].x - position.x - offset)).toBeLessThan(1);
          expect(Math.abs(current[i].y - position.y)).toBeLessThan(1);
        });
        expect(Math.abs((await toolbar.boundingBox())!.height - initialHeight)).toBeLessThan(1);
        const description = page.locator(
          '.settings-content[data-state="active"] .settings-description',
        );
        if (hiddenCount) {
          await expect(description).toHaveCount(0);
          const panel = page.locator(
            label === dns ? ".dns-query-log .dns-panel" : ".application-logs .logs-panel",
          );
          await expect(panel).toBeInViewport();
          const header = (await toolbar.boundingBox())!;
          panelGaps.push((await panel.boundingBox())!.y - header.y - header.height);
        } else {
          await expect(description).toBeVisible();
          expect((await description.innerText()).length).toBeGreaterThan(30);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
      }
      expect(
        panelGaps[1],
        "Logs and DNS queries start at the same distance below the toolbar",
      ).toBeCloseTo(panelGaps[0], 1);
      await expect(name).toHaveValue("Unsaved header regression");
      expect(
        await saveNode!.evaluate((node) => node === document.querySelector("#save-settings")),
      ).toBe(true);
      expect(writes).toEqual([]);
    });
  }
}

// Arm before Playwright waits for the tab to be actionable. Start the 450 ms
// sampling window on the real pointer event so CI scheduling cannot consume it.
async function captureContextAction(tab: Locator) {
  const capture = await tab.evaluateHandle((trigger) => {
    const frames: {
      positions: number[];
      count: number;
      width: number;
      barWidth: number;
      saveOpacity: number;
    }[] = [];
    const result = new Promise<typeof frames>((resolve, reject) => {
      trigger.addEventListener(
        "pointerdown",
        () => {
          const until = performance.now() + 450;
          const measure = () => {
            const row = Array.from(
              document.querySelectorAll<HTMLElement>(
                '.app-tab-content[data-state="active"] .page-controls-actions',
              ),
            ).find((element) => element.getClientRects().length > 0);
            const bar = row?.querySelector(".context-add svg .horizontal");
            if (!row || !bar) return reject(new Error("Toolbar or context action disappeared"));
            const buttons = row.querySelectorAll("button");
            frames.push({
              positions: [...buttons].flatMap((button) => {
                const { x, y } = button.getBoundingClientRect();
                return [x, y];
              }),
              count: buttons.length,
              saveOpacity: Number(getComputedStyle(buttons[0].closest(".toolbar-action")!).opacity),
              barWidth: parseFloat(getComputedStyle(bar).width),
              width: document.documentElement.scrollWidth,
            });
            if (performance.now() < until) requestAnimationFrame(measure);
            else resolve(frames);
          };
          measure();
        },
        { capture: true, once: true },
      );
    });
    return { result };
  });
  try {
    await tab.click();
    return await capture.evaluate(({ result }) => result);
  } finally {
    await capture.dispose();
  }
}

test("recording replaces Add without shifting the toolbar during tab changes", async ({
  page,
  dnsUrl,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await setup(page, dnsUrl, "en");
  await expect(page.getByRole("button", { name: "Add profile", exact: true })).toBeVisible();
  const icon = page.locator(".settings-toolbar .context-add svg");
  const iconNode = await icon.elementHandle();
  const horizontalBar = icon.locator("rect.horizontal");
  const initialBarWidth = await horizontalBar.evaluate((node) =>
    parseFloat(getComputedStyle(node).width),
  );
  const frames = await captureContextAction(
    page.getByRole("tab", { name: "DNS queries", exact: true }),
  );
  for (const frame of frames) {
    expect(frame.count).toBe(4);
    frame.positions.forEach((position, index) => {
      expect(Math.abs(position - frames[0].positions[index])).toBeLessThan(1);
    });
    expect(frame.width).toBeLessThanOrEqual(390);
  }
  expect(
    frames.some((frame) => frame.barWidth > 4.1 && frame.barWidth < initialBarWidth - 0.1),
  ).toBe(true);
  expect(frames.at(-1)!.barWidth).toBeCloseTo(4, 1);
  expect(frames.some(({ saveOpacity }) => saveOpacity > 0 && saveOpacity < 1)).toBe(true);
  expect(frames.at(-1)!.saveOpacity).toBe(0);
  const actions = page.locator(".settings-toolbar .page-controls-actions");
  await expect(actions.getByRole("button", { name: "Start recording", exact: true })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Add profile", exact: true })).toHaveCount(0);
  const returning = await captureContextAction(
    page.getByRole("tab", { name: "Profiles", exact: true }),
  );
  expect(returning.some(({ saveOpacity }) => saveOpacity > 0 && saveOpacity < 1)).toBe(true);
  expect(returning.at(-1)!.saveOpacity).toBe(1);
  await expect(actions.getByRole("button", { name: "Add profile", exact: true })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Start recording", exact: true })).toHaveCount(
    0,
  );
  await expect
    .poll(async () => {
      const barWidth = await horizontalBar.evaluate((node) =>
        parseFloat(getComputedStyle(node).width),
      );
      return Math.abs(barWidth - initialBarWidth);
    })
    .toBeLessThan(0.1);
  expect(
    await iconNode!.evaluate(
      (node) => node === document.querySelector(".settings-toolbar .context-add svg"),
    ),
  ).toBe(true);
});

for (const width of [390, 1280]) {
  for (const section of ["Groups", "Subscriptions"]) {
    test(`context action keeps its position between ${section} and Settings (${width}px)`, async ({
      page,
      dnsUrl,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await setup(page, dnsUrl, "en");
      // Remember the target collection before measuring one main-tab change.
      // Settings -> Routing (Groups) -> Subscriptions is two transitions:
      // the intermediate Groups toolbar already changes the shared icon mode
      // to Add, so the following Add -> Add switch has no morph to measure.
      for (const name of ["Routing", section, "Settings"]) {
        if (name !== section) {
          const menu = page.getByRole("button", { name: "Open menu", exact: true });
          if (await menu.isVisible()) await menu.click();
        }
        await page.getByRole("tab", { name, exact: true }).click();
      }
      await page.getByRole("tab", { name: "DNS queries", exact: true }).click();
      const activeRow = page.locator(
        '.app-tab-content[data-state="active"] .page-controls-actions:visible',
      );
      await expect(
        activeRow.getByRole("button", { name: "Start recording", exact: true }),
      ).toBeVisible();
      await expect(activeRow.locator(".context-add-motion")).toHaveCSS("opacity", "1");
      await expect(activeRow.locator(".context-add svg .horizontal")).toHaveCSS("width", "4px");

      async function switchSection(name: string) {
        const menu = page.getByRole("button", { name: "Open menu", exact: true });
        if (await menu.isVisible()) await menu.click();
        const frames = await captureContextAction(
          page.getByRole("tab", {
            name: name === "Settings" ? "Settings" : "Routing",
            exact: true,
          }),
        );
        for (const frame of frames) {
          expect(frame.count).toBe(4);
          frame.positions.forEach((position, index) => {
            expect(Math.abs(position - frames[0].positions[index])).toBeLessThan(1);
          });
          expect(frame.width).toBeLessThanOrEqual(width);
        }
        // The same pair of rounded bars changes width, instead of swapping a path and a dot.
        expect(frames.some((frame) => frame.barWidth > 4.1 && frame.barWidth < 9.9)).toBe(true);
        expect(frames.at(-1)!.barWidth).toBeCloseTo(name === "Settings" ? 4 : 10, 1);
        // The mobile menu closes on selection; check the selected trigger
        // without requiring it to remain visible, then verify the visible mini-tab.
        const selectedTop = page.locator('main nav [data-tabs-trigger][data-state="active"]');
        await expect(selectedTop).toHaveText(name === "Settings" ? "Settings" : "Routing");
        await expect(selectedTop).toHaveAttribute("aria-selected", "true");
        if (width <= 700)
          await expect(page.locator(".mobile-dropdown-btn")).toHaveAttribute(
            "aria-expanded",
            "false",
          );
        await expect(
          page.getByRole("tab", { name: name === "Settings" ? "DNS queries" : name, exact: true }),
        ).toHaveAttribute("aria-selected", "true");
      }

      await switchSection(section);
      await switchSection("Settings");
      await expect(
        activeRow.getByRole("button", { name: "Start recording", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("tab", { name: "DNS queries", exact: true })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
  }
}

for (const tab of ["General", "Profiles", "DNS queries", "Logs"]) {
  test(`settings remembers ${tab} after reload`, async ({ page, dnsUrl }) => {
    const writes = await setup(page, dnsUrl, "en");
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await page.reload();
    await expect(page.getByRole("tab", { name: "Settings", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    expect(writes).toEqual([]);
  });
}

for (const tab of ["removed-tab", "keenetic"]) {
  test(`settings falls back from unavailable stored tab ${tab}`, async ({ page, dnsUrl }) => {
    test.skip(
      tab === "keenetic" && process.env.VITE_ENTWARE_KN === "1",
      "Keenetic tab exists in this build",
    );
    await page.addInitScript((value) => {
      if (!localStorage.getItem("settings_tab"))
        localStorage.setItem("settings_tab", JSON.stringify({ value }));
    }, tab);
    await setup(page, dnsUrl, "en");
    await expect(page.getByRole("tab", { name: "Profiles", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    await page.reload();
    await expect(page.getByRole("tab", { name: "Profiles", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
  });
}
