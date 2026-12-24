import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test as base, expect, type Page } from "@playwright/test";

import type { DnsQuery } from "../../../src/mt-c/modules/settings/dns/data";
import { openMobileNavigation } from "./fixtures/navigation";

const sample: DnsQuery[] = [
  {
    id: 3,
    time_ms: 3000,
    client: "192.168.1.10",
    domain: "example.com",
    qtype: 1,
    protocol: "udp",
  },
  {
    id: 2,
    time_ms: 2000,
    client: "192.168.1.11",
    domain: "example.com",
    qtype: 28,
    protocol: "tcp",
  },
  {
    id: 1,
    time_ms: 1000,
    client: "192.168.1.10",
    domain: "another.net",
    qtype: 65,
    protocol: "udp",
  },
];
function frame(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
function createBackend() {
  const state = {
    history: [...sample],
    through: 3,
    connections: 0,
    snapshots: 0,
    clears: 0,
    failNext: false,
    unavailable: false,
    holdEnd: false,
  };
  const clients = new Set<ServerResponse>();
  const pending = new Map<ServerResponse, number>();
  const broadcast = (event: string, data: unknown) => {
    for (const res of clients) res.write(frame(event, data));
  };
  const server = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, DELETE, OPTIONS");
    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    if (req.url?.endsWith("/stream")) {
      state.connections++;
      if (state.failNext || state.unavailable) {
        state.failNext = false;
        res.writeHead(503).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      const queries = [...state.history].reverse();
      res.write(
        frame("snapshot_begin", { capacity: 1000, count: queries.length, through: state.through }),
      );
      for (let offset = 0; offset < queries.length; offset += 32)
        res.write(frame("snapshot_chunk", { offset, queries: queries.slice(offset, offset + 32) }));
      if (state.holdEnd) pending.set(res, state.through);
      else res.write(frame("snapshot_end", { through: state.through }));
      clients.add(res);
      res.on("close", () => {
        clients.delete(res);
        pending.delete(res);
      });
      return; // A genuinely open HTTP response, not a completed route.fulfill mock.
    }
    res.setHeader("Content-Type", "application/json");
    if (req.method === "DELETE") {
      state.history = [];
      state.clears++;
      pending.clear();
      broadcast("clear", {});
      res.end(JSON.stringify({ cleared: true }));
    } else {
      state.snapshots++;
      res.end(JSON.stringify({ queries: state.history, capacity: 1000 }));
    }
  });
  return {
    state,
    server,
    clients,
    setCapture(enabled: boolean) {
      if (!enabled) state.history = [];
      broadcast("capture", {
        enabled,
        memory_limit: 1024 * 1024,
        memory_used: 0,
        count: state.history.length,
        capacity: 1000,
      });
    },
    endSnapshot() {
      for (const [res, through] of pending) res.write(frame("snapshot_end", { through }));
      pending.clear();
    },
    emit(row: DnsQuery) {
      state.through = row.id;
      state.history = [row, ...state.history].slice(0, 1000);
      broadcast("query", row);
    },
    disconnect() {
      for (const res of clients) res.destroy();
      clients.clear();
      pending.clear();
    },
  };
}
type Backend = ReturnType<typeof createBackend> & { url: string };
const test = base.extend<{ dns: Backend }>({
  dns: async ({}, use) => {
    const backend = createBackend();
    await new Promise<void>((resolve) => backend.server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(backend.server.address() as AddressInfo).port}`;
    try {
      await use({ ...backend, url });
    } finally {
      backend.disconnect();
      backend.server.closeAllConnections();
      await new Promise<void>((resolve) => backend.server.close(() => resolve()));
    }
  },
});
async function setup(
  page: Page,
  dns: Backend,
  groups: unknown[] = [],
  subscriptions: unknown[] = [],
) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice("/api/v1".length);
    if (path.startsWith("/system/dns/")) {
      await route.continue({ url: `${dns.url}${path}` });
      return;
    }
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }
    const fixtures: Record<string, unknown> = {
      "/auth": { enabled: false },
      "/groups": { groups },
      "/subscriptions": { subscriptions },
      "/profiles": { profiles: [] },
      "/system/interfaces": { interfaces: [] },
      "/system/update/status": { stage: "idle" },
    };
    await route.fulfill({ json: fixtures[path.replace(/\/$/, "")] ?? {} });
  });
  await page.goto("/");
  await openMobileNavigation(page);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "DNS queries", exact: true }).click();
  const region = page.locator(".dns-query-log");
  await expect(region).toBeVisible();
  return region;
}
const liveQuery = (): DnsQuery => ({ ...sample[0], id: 4, domain: "live.example", time_ms: 4000 });

function seedHistory(dns: Backend, count: number) {
  dns.state.through = count;
  dns.state.history = Array.from({ length: count }, (_, index) => ({
    ...sample[0],
    id: count - index,
    domain: `host${count - index}.example`,
  }));
}

test("one open connection receives immediate updates without 3-second polling", async ({
  page,
  dns,
}) => {
  const region = await setup(page, dns);
  await expect(region.locator("tbody tr")).toHaveCount(3);
  dns.emit(liveQuery());
  await expect(region.locator("tbody tr")).toHaveCount(4);
  await expect(region).toHaveAttribute("aria-busy", "false");
  await expect(region.getByText("Live", { exact: true })).toHaveCount(0);
  await page.waitForTimeout(3400); // Prove the removed polling interval does not recur.
  expect(dns.state.connections).toBe(1);
  expect(dns.state.snapshots).toBe(0);
});
test("partial snapshots do not appear until end; reconnect discards unfinished staging", async ({
  page,
  dns,
}) => {
  dns.state.holdEnd = true;
  const region = await setup(page, dns);
  await expect.poll(() => dns.clients.size).toBe(1);
  await expect(region).toHaveAttribute("aria-busy", "true");
  await expect(region.locator("tbody tr")).toHaveCount(0);
  dns.disconnect();
  dns.state.history = [{ ...sample[0], id: 9, domain: "replacement.example" }];
  dns.state.through = 9;
  await expect.poll(() => dns.state.connections).toBe(2);
  await expect.poll(() => dns.clients.size).toBe(1);
  dns.endSnapshot();
  await expect(region.locator("tbody tr")).toHaveCount(1);
  await expect(region.locator("tbody")).toContainText("replacement.example");
  await expect(region).toHaveAttribute("aria-busy", "false");
  expect(dns.state.snapshots).toBe(0);
});
test("DNS journal filters and groups all matching rows", async ({ page, dns }) => {
  const region = await setup(page, dns);
  await expect(region.locator("tbody tr")).toHaveCount(3);
  await region.getByRole("searchbox").fill("EXAMPLE");
  await expect(region.locator("tbody tr")).toHaveCount(2);
  await region.locator('[data-select-trigger][aria-label="Device"]').click();
  await page.getByRole("option", { name: "192.168.1.10", exact: true }).click();
  await expect(region.locator("tbody tr")).toHaveCount(1);
  await region.locator('[data-select-trigger][aria-label="Device"]').click();
  await page.getByRole("option", { name: "All devices", exact: true }).click();
  await region.getByRole("searchbox").fill("");
  await region.getByRole("button", { name: "Group by domain" }).click();
  await expect(region.locator("tbody tr")).toHaveCount(2);
  await expect(region.locator("tbody tr").first()).toContainText("192.168.1.11");
});
test("pause closes the subscription; resume and reconnect replace the snapshot", async ({
  page,
  dns,
}) => {
  const region = await setup(page, dns);
  await expect(region.locator("tbody tr")).toHaveCount(3);
  await region.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => dns.clients.size).toBe(0);
  await expect(region.locator(".dns-toolbar").getByRole("status")).toHaveText(
    "Viewing is paused; recording continues.",
  );
  dns.emit(liveQuery());
  await expect(region.locator("tbody tr")).toHaveCount(3);
  await region.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(region.locator("tbody tr")).toHaveCount(4);
  dns.disconnect();
  await expect(region.getByRole("alert")).toHaveText("Failed to load DNS queries");
  await expect(region.locator(".dns-toolbar").getByRole("status")).toBeHidden();
  await expect(region.locator("tbody tr")).toHaveCount(4);
  await expect(region.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0);
  await expect.poll(() => dns.state.connections).toBe(3);
  await expect(region.locator(".dns-toolbar").getByRole("status")).toHaveCount(0);
  await expect(region.locator("tbody tr")).toHaveCount(4);
});
for (const width of [1280, 390]) {
  test(`disabled recording shows one status during a connection failure at ${width}px`, async ({
    page,
    dns,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const region = await setup(page, dns);
    await expect(region.locator("tbody tr")).toHaveCount(3);
    dns.setCapture(false);
    await expect(region.getByText("DNS recording is off", { exact: true })).toBeVisible();
    await expect(region.getByRole("alert")).toHaveCount(0);
    dns.state.unavailable = true;
    dns.disconnect();
    await expect(region.getByRole("alert")).toHaveText("Failed to load DNS queries");
    await expect(region.getByText("DNS recording is off", { exact: true })).toHaveCount(0);
    await expect(region.locator(".placeholder")).toHaveCount(1);
    await expect(region.locator("tbody tr")).toHaveCount(0);
    dns.state.unavailable = false;
    await expect(region.getByText("DNS recording is off", { exact: true })).toBeVisible();
    await expect(region.getByRole("alert")).toHaveCount(0);
  });
}

test("clear broadcasts and a failed connection retries without a snapshot GET", async ({
  page,
  dns,
}) => {
  dns.state.failNext = true;
  const region = await setup(page, dns);
  await expect(region.locator("tbody tr")).toHaveCount(3);
  expect(dns.state.connections).toBe(2);
  await region.getByRole("button", { name: "Clear history" }).click();
  await page
    .getByRole("dialog", { name: "Clear history", exact: true })
    .getByRole("button", { name: "Clear history", exact: true })
    .click();
  await expect(region.getByText("No DNS queries captured yet")).toBeVisible();
  expect(dns.state.clears).toBe(1);
  expect(dns.state.snapshots).toBe(0);
});
test("DNS streaming controls and long records fit a phone viewport", async ({ page, dns }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const region = await setup(page, dns);
  await expect(region.locator("tbody tr")).toHaveCount(3);
  await expect(region.getByRole("button", { name: "Group by domain" })).toBeVisible();
  const domain = `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.example`;
  dns.emit({ ...liveQuery(), domain, client: "2001:db8:1234:5678:abcd:ef01:2345:6789" });
  await expect(region.locator("tbody tr")).toHaveCount(4);
  await expect(region.getByText(domain, { exact: true })).toBeVisible();
  await region.locator('[data-select-trigger][aria-label="Device"]').click();
  await expect(page.getByRole("option", { name: "All devices", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(region.locator('[data-select-trigger][aria-label="Device"]')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await region.getByRole("button", { name: "Group by domain" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

for (const width of [1280, 390]) {
  test(`DNS tab preserves filters when switching sections (${width}px)`, async ({ page, dns }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    seedHistory(dns, 90);
    const region = await setup(page, dns);
    await expect(region.locator(".dns-table")).toHaveAttribute("aria-rowcount", "91");
    await expect(region.locator('tbody[data-virtual-index="0"]')).toBeInViewport();
    const save = page.locator("#save-settings");
    const saveNode = await save.elementHandle();
    await expect(save).toBeHidden();
    await region.getByRole("searchbox").fill("example");
    await page.keyboard.press("Control+f");
    await expect(region.getByRole("searchbox")).toBeFocused();
    await region.getByRole("button", { name: "Group by domain" }).click();
    await expect(region.locator(".dns-table")).toHaveAttribute("aria-rowcount", "91");
    await expect(region.locator('tbody[data-virtual-index="0"]')).toBeInViewport();
    for (let i = 0; i < 3; i++) {
      await page.getByRole("tab", { name: "Profiles", exact: true }).click();
      await expect(region).toBeHidden();
      await expect(save).toBeVisible();
      expect(
        await page.evaluate(() => {
          const event = new KeyboardEvent("keydown", {
            key: "f",
            code: "KeyF",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          });
          document.dispatchEvent(event);
          return event.defaultPrevented;
        }),
      ).toBe(false);
      await page.getByRole("tab", { name: "DNS queries", exact: true }).click();
      await expect(page.getByRole("tab", { name: "DNS queries", exact: true })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(region.getByRole("searchbox")).toHaveValue("example");
      await expect(region.getByRole("button", { name: "Individual queries" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
    await expect(page.locator(".settings-page .page-controls")).toHaveCount(1);
    await expect(save).toBeHidden();
    expect(
      await saveNode!.evaluate((node) => node === document.querySelector("#save-settings")),
    ).toBe(true);
    expect(dns.state.connections).toBeGreaterThanOrEqual(1);
    expect(dns.state.snapshots).toBe(0);
  });
}

test("scrolls through the full virtual history and recovers from an empty search", async ({
  page,
  dns,
}) => {
  seedHistory(dns, 500);
  const region = await setup(page, dns);
  const entries = region.locator(".entry");
  await expect(entries.first()).toContainText("host500.example");
  await expect(region.locator(".pagination")).toHaveCount(0);
  await expect(region.locator(".dns-table")).toHaveAttribute("aria-rowcount", "501");
  expect(await entries.count()).toBeLessThan(100);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await expect(region.getByText("host250.example", { exact: true })).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(entries.last()).toContainText("host1.example");
  await expect(entries.last()).toBeInViewport();
  expect(await entries.count()).toBeLessThan(100);
  await region.getByRole("searchbox").fill("does-not-exist");
  await expect(region.getByText("No matching DNS queries", { exact: true })).toBeVisible();
  await region.getByRole("searchbox").fill("");
  await expect(entries.first()).toContainText("host500.example");
  await expect(region.locator(".dns-table")).toHaveAttribute("aria-rowcount", "501");
});

for (const width of [390, 700, 1000, 1160, 1280]) {
  test(`scroll-to-top leaves the last journal action accessible (${width}px)`, async ({
    page,
    dns,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    seedHistory(dns, 65);
    const region = await setup(page, dns);
    await expect(region.locator(".entry").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = region.locator(".entry").filter({ hasText: "host1.example" });
    await expect(last).toBeInViewport();
    const add = last.getByRole("button", { name: "Add to group" });
    const toTop = page.getByRole("button", { name: "Back to top", exact: true });
    if (width > 668) {
      await expect(toTop).toBeVisible();
    } else {
      await expect(toTop).toBeHidden();
    }
    await expect(add).toBeInViewport();
    await add.click({ trial: true });
    if (width > 668) {
      await toTop.click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(toTop).toBeHidden();
      await expect(region.locator(".entry").first()).toContainText("host65.example");
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(toTop).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(toTop).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test("the group replaces the add icon for matched snapshot and live queries", async ({
  page,
  dns,
}) => {
  const group = {
    id: "abcd1234",
    name: "Office",
    interface: "eth0",
    color: "#abcdef",
    enable: true,
    rules: [],
  };
  const subscription = {
    ...group,
    id: "1234abcd",
    name: "Blocklist",
    url: "https://example.org/rules",
  };
  dns.state.history = [
    { ...sample[0], match_id: group.id },
    sample[1],
    { ...sample[2], match_id: subscription.id },
  ];
  const region = await setup(page, dns, [group], [subscription]);
  const results = region.locator("td.result");
  await expect(results.first()).toHaveText(group.name);
  await expect(results.first().getByRole("button")).toHaveCount(0);
  const add = results.nth(1).getByRole("button", { name: "Add to group" });
  await expect(add).toHaveText("");
  await add.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Add to group");
  dns.emit({ ...sample[2], id: 4, time_ms: 4000, match_id: group.id });
  await expect(results).toHaveText(["Office", "Office", "", "Blocklist"]);
});

test("journal centers headers and keeps colored query types on one line", async ({ page, dns }) => {
  dns.state.through = 5;
  dns.state.history[1] = { ...sample[1], match_id: "abcd1234" };
  dns.state.history.unshift(
    { ...sample[0], id: 5, time_ms: 3200, qtype: 65 },
    { ...sample[0], id: 4, time_ms: 3100, qtype: 28 },
  );
  const region = await setup(page, dns, [
    { id: "abcd1234", name: "Group with a long name", interface: "eth0", enable: true, rules: [] },
  ]);
  const add = region.locator(".entry button.add").first();
  const badge = region.locator(".entry .match");
  const headers = region.getByRole("columnheader");
  const columnPositions = () =>
    region.locator("th.time-sort-header, th.domain-sort-header").evaluateAll((cells) =>
      cells.map((cell) => {
        const { x, width } = cell.getBoundingClientRect();
        return { x, width };
      }),
    );
  async function checkHeadings(count: number) {
    await expect(headers).toHaveCount(count);
    const offsets = await headers.or(region.locator("td.type")).evaluateAll((cells) =>
      cells.map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell.firstElementChild!);
        const content = range.getBoundingClientRect();
        const column = cell.getBoundingClientRect();
        return Math.abs((content.left + content.right - column.left - column.right) / 2);
      }),
    );
    for (const offset of offsets) expect(offset).toBeLessThanOrEqual(1);
  }
  await expect(add).toBeVisible();
  const combined = region.locator(".query-details").first();
  await expect(combined).toHaveText("IPv4 · IPv6 · HTTPS (3)");
  const colors = await combined
    .locator("span")
    .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).color));
  expect(new Set(colors).size).toBe(3);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 700, 720, 1040, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await combined.evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      const cell = button.closest("td")!.getBoundingClientRect();
      return (
        bounds.height <= parseFloat(getComputedStyle(button).lineHeight) + 1 &&
        bounds.left >= cell.left - 1 &&
        bounds.right <= cell.right + 1 &&
        cell.right <= innerWidth
      );
    });
    expect(fits, `combined type at ${width}px`).toBe(true);
    if (width <= 700) continue;
    await checkHeadings(5);
    const offset = await add.evaluate((button) => {
      const icon = button.getBoundingClientRect();
      const cell = button.closest("td")!.getBoundingClientRect();
      return Math.abs((icon.left + icon.right - cell.left - cell.right) / 2);
    });
    expect(offset).toBeLessThanOrEqual(1);
    const gap = await badge.evaluate(
      (label) =>
        label.closest("table")!.getBoundingClientRect().right - label.getBoundingClientRect().right,
    );
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(16);
    const individual = await columnPositions();
    await region.getByRole("button", { name: "Group by domain" }).click();
    await checkHeadings(4);
    expect(await columnPositions()).toEqual(individual);
    await region.getByRole("button", { name: "Individual queries" }).click();
  }
});

for (const width of [1280, 390]) {
  test(`time header alternates newest/oldest and preserves live sorting (${width}px)`, async ({
    page,
    dns,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    // A router clock adjustment can make arrival IDs differ from wall time.
    dns.state.history = [
      { ...sample[0], id: 3, time_ms: 1000, domain: "late-arrival.example" },
      { ...sample[0], id: 2, time_ms: 9000, domain: "newest.example" },
      { ...sample[0], id: 1, time_ms: 3000, domain: "middle.example" },
    ];
    const region = await setup(page, dns);
    const header = region.locator(".time-sort-header");
    const sort = region.getByRole("button", { name: "Time", exact: true });
    const domains = region.locator("tbody td.domain .cell-value");
    await expect(sort).toBeVisible();
    await expect(header).toHaveAttribute("aria-sort", "descending");
    await expect(sort).toHaveAttribute("title", "Oldest first");
    await expect(domains).toHaveText(["newest.example", "middle.example", "late-arrival.example"]);
    await sort.focus();
    await page.keyboard.press("Enter");
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    await expect(sort).toHaveAttribute("title", "Newest first");
    await expect(domains).toHaveText(["late-arrival.example", "middle.example", "newest.example"]);
    await page.keyboard.press("Space");
    await expect(header).toHaveAttribute("aria-sort", "descending");
    await sort.click(); // Third click returns to ascending, never to an unsorted state.
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    await region.getByRole("searchbox").fill("example");
    dns.emit({ ...liveQuery(), time_ms: 7000 });
    await expect(domains).toHaveText([
      "late-arrival.example",
      "middle.example",
      "live.example",
      "newest.example",
    ]);
    expect(dns.state.connections).toBe(1);
    dns.disconnect();
    await expect.poll(() => dns.state.connections).toBe(2);
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    await expect(domains).toHaveText([
      "late-arrival.example",
      "middle.example",
      "live.example",
      "newest.example",
    ]);
    await expect(region.getByRole("searchbox")).toHaveValue("example");
    expect(dns.state.snapshots).toBe(0);
    await page.locator(".locale button").click();
    const russianSort = region.getByRole("button", { name: "Время", exact: true });
    await expect(russianSort).toHaveAttribute("title", "Сначала новые");
    await russianSort.click();
    await expect(header).toHaveAttribute("aria-sort", "descending");
    await expect(russianSort).toHaveAttribute("title", "Сначала старые");
    await region.getByRole("button", { name: "Группировать по домену" }).click();
    await expect(region.getByRole("button", { name: "Время", exact: true })).toBeVisible();
    await expect(header).toHaveAttribute("aria-sort", "descending");
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  });
}

test("shows the local date in the header and only marks changes of day in the rows", async ({
  page,
  dns,
}) => {
  const midnight = await page.evaluate(() => new Date(2026, 11, 24).getTime());
  dns.state.history = [
    { ...sample[0], time_ms: midnight + 2000, domain: "charlie.example" },
    { ...sample[1], time_ms: midnight, domain: "alpha.example" },
    { ...sample[2], time_ms: midnight - 1000, domain: "bravo.example" },
  ];
  const region = await setup(page, dns);
  await page.locator(".locale button").click();
  const times = region.locator(".timestamp-value");
  const dates = region.locator(".time-sort-header, .timestamp-value .date");
  await expect(region.getByRole("row")).toHaveCount(4);
  await expect(times.first()).toHaveText("00:00:02");
  await expect(dates).toHaveText(["24.12.2026", "23.12.2026"]);
  await expect(times.nth(1)).toHaveText("00:00:00");
  await expect(times.nth(1)).toHaveAttribute("title", "24.12.2026, 00:00:00.000");
  dns.emit({ ...liveQuery(), time_ms: midnight + 3000 });
  await expect(times.nth(1)).toHaveText("00:00:02");
  await expect(dates).toHaveText(["24.12.2026", "23.12.2026"]);
  await region.getByRole("button", { name: "Время", exact: true }).click();
  await expect(dates).toHaveText(["23.12.2026", "24.12.2026"]);
  await region.getByRole("button", { name: "Домен", exact: true }).click();
  await expect(dates).toHaveText(["24.12.2026", "23.12.2026", "24.12.2026"]);
  await region.getByRole("searchbox").fill("live");
  await expect(dates).toHaveText(["24.12.2026"]);
});

for (const width of [1280, 390]) {
  test(`the pinned date tracks the visible day under Settings at ${width}px`, async ({
    page,
    dns,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const midnight = await page.evaluate(() => new Date(2026, 11, 24).getTime());
    seedHistory(dns, 140);
    dns.state.history = dns.state.history.map((row) => ({
      ...row,
      time_ms: midnight + (row.id - 70) * 1000,
    }));
    const region = await setup(page, dns);
    const date = region.getByRole("button", { name: "Time", exact: true });
    await expect(date).toHaveText("12/24/2026");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(date).toHaveText("12/23/2026");
    await expect(date).toBeInViewport();
    const toolbar = await page.locator(".settings-toolbar").boundingBox();
    const header = await region.locator("thead").boundingBox();
    expect(Math.abs(header!.y - toolbar!.y - toolbar!.height)).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(date).toHaveText("12/24/2026");
  });
}

test("time sorting includes offscreen queries and preserves filters", async ({ page, dns }) => {
  seedHistory(dns, 65);
  dns.state.history = dns.state.history.map((row) => ({ ...row, time_ms: row.id * 1000 }));
  const region = await setup(page, dns);
  await region.getByRole("searchbox").fill("host");
  await region.locator('[data-select-trigger][aria-label="Device"]').click();
  await page.getByRole("option", { name: "192.168.1.10", exact: true }).click();
  const rows = region.locator(".entry");
  await expect(rows.first()).toContainText("host65.example");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(rows.last()).toContainText("host1.example");
  await region.getByRole("button", { name: "Time", exact: true }).click();
  await expect(rows.first()).toContainText("host1.example");
  await expect(region.getByRole("searchbox")).toHaveValue("host");
  await expect(region.locator('[data-select-trigger][aria-label="Device"]')).toContainText(
    "192.168.1.10",
  );
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(rows.last()).toContainText("host65.example");
  expect(dns.state.connections).toBe(1);
  expect(dns.state.snapshots).toBe(0);
});

test("domain grouping uses the same time direction rather than request count", async ({
  page,
  dns,
}) => {
  dns.state.through = 4;
  dns.state.history = [
    { ...sample[0], id: 4, time_ms: 9000, domain: "new.example" },
    { ...sample[0], id: 3, time_ms: 3000, domain: "busy.example" },
    { ...sample[0], id: 2, time_ms: 2000, domain: "busy.example" },
    { ...sample[0], id: 1, time_ms: 1000, domain: "old.example" },
  ];
  const region = await setup(page, dns);
  await region.getByRole("button", { name: "Group by domain" }).click();
  const domains = region.locator("tbody td.domain .cell-value");
  const sort = region.getByRole("button", { name: "Time", exact: true });
  await expect(region.locator(".time-sort-header")).toHaveAttribute("aria-sort", "descending");
  await expect(domains).toHaveText(["new.example", "busy.example", "old.example"]);
  await sort.click();
  await expect(domains).toHaveText(["old.example", "busy.example", "new.example"]);
  dns.emit({ ...liveQuery(), id: 5, time_ms: 10000, domain: "old.example" });
  await expect(domains).toHaveText(["busy.example", "new.example", "old.example"]);
  await region.getByRole("button", { name: "Individual queries" }).click();
  await expect(region.locator(".time-sort-header")).toHaveAttribute("aria-sort", "ascending");
  await expect(region.locator("tbody tr").first()).toContainText("old.example");
  expect(dns.state.connections).toBe(1);
});

test("time sorting preserves combined-question membership and details", async ({ page, dns }) => {
  dns.state.through = 4;
  dns.state.history = [
    { ...sample[0], id: 4, time_ms: 6000, domain: "later.example" },
    { ...sample[0], id: 3, time_ms: 1500, domain: "related.example", qtype: 65 },
    { ...sample[0], id: 2, time_ms: 1200, domain: "related.example", qtype: 28 },
    { ...sample[0], id: 1, time_ms: 1000, domain: "related.example", qtype: 1 },
  ];
  const region = await setup(page, dns);
  const rows = region.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("later.example");
  const combined = rows.filter({ hasText: "related.example" });
  const before = await combined.boundingBox();
  await combined.locator(".query-details").click();
  const popup = page.getByRole("dialog", { name: "DNS query details" });
  await expect(popup.locator(".raw-query")).toHaveCount(3);
  expect((await combined.boundingBox())!.height).toBe(before!.height);
  await page.keyboard.press("Escape");
  await expect(popup).not.toBeVisible();
  await expect(combined.locator(".query-details")).toBeFocused();
  await region.getByRole("button", { name: "Time", exact: true }).click();
  await expect(rows.first()).toContainText("related.example");
  await combined.locator(".query-details").click();
  await expect(popup.locator(".raw-query")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(region.getByRole("button", { name: "Combine related queries" })).toHaveCount(0);
  await region.getByRole("button", { name: "Group by domain" }).click();
  await expect(rows).toHaveCount(2);
  await region.getByRole("button", { name: "Individual queries" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("related.example");
  await rows.filter({ hasText: "related.example" }).locator(".query-details").click();
  await expect(popup.locator(".raw-query")).toHaveCount(3);
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText("later.example");
  expect(dns.state.connections).toBe(1);
});

for (const width of [1280, 390]) {
  test(`group count sorting covers offscreen domains and live updates at ${width}px`, async ({
    page,
    dns,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    seedHistory(dns, 65);
    for (let id = 66; id <= 69; id++)
      dns.state.history.unshift({ ...sample[0], id, time_ms: id * 1000, domain: "host1.example" });
    dns.state.through = 69;
    const region = await setup(page, dns);
    await region.getByRole("button", { name: "Group by domain" }).click();
    const count = region.getByRole("button", { name: "Requests", exact: true });
    const domains = region.locator("tbody td.domain .cell-value");
    await count.click();
    await expect(domains.first()).toHaveText("host1.example");
    await expect(region.locator(".dns-table")).toHaveAttribute("aria-rowcount", "66");
    expect(await domains.count()).toBeLessThan(65);
    await expect(region.locator(".count-sort-header")).toHaveAttribute("aria-sort", "descending");
    await expect(region.locator(".time-sort-header")).toHaveAttribute("aria-sort", "none");
    await count.click();
    await expect(domains.first()).not.toHaveText("host1.example");
    await expect(region.locator(".count-sort-header")).toHaveAttribute("aria-sort", "ascending");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(domains.last()).toHaveText("host1.example");
    await count.click();
    await expect(domains.first()).toHaveText("host1.example");
    for (let id = 70; id <= 75; id++)
      dns.emit({ ...sample[0], id, time_ms: id * 1000, domain: "host2.example" });
    await expect(domains.first()).toHaveText("host2.example");
    await page.locator(".locale button").click();
    await expect(region.getByRole("button", { name: "Запросы", exact: true })).toHaveAttribute(
      "title",
      "Сначала меньше запросов",
    );
    await region.getByRole("button", { name: "Время", exact: true }).click();
    await expect(region.locator(".count-sort-header")).toHaveAttribute("aria-sort", "none");
    await expect(region.locator(".time-sort-header")).toHaveAttribute("aria-sort", "descending");
    expect(dns.state.connections).toBe(1);
  });
}

test("latest failed DNS action replaces the previous operation error without losing rows", async ({
  page,
  dns,
}) => {
  const region = await setup(page, dns);
  await expect(region.locator("tbody tr")).toHaveCount(3);
  dns.setCapture(true);
  const stop = page.getByRole("button", { name: "Stop recording", exact: true });
  await expect(stop).toBeEnabled();
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "PUT, DELETE, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
  };
  for (const path of ["capture", "queries"]) {
    await page.route(`**/api/v1/system/dns/${path}`, async (route) => {
      await route.fulfill(
        route.request().method() === "OPTIONS"
          ? { status: 204, headers }
          : { status: 500, headers, json: { error: "Operation failed" } },
      );
    });
  }
  for (const action of ["stop", "clear", "stop"]) {
    const clearing = action === "clear";
    await (
      clearing ? region.getByRole("button", { name: "Clear history", exact: true }) : stop
    ).click();
    await page
      .getByRole("dialog", { name: clearing ? "Clear history" : "Stop recording?", exact: true })
      .getByRole("button", { name: clearing ? "Clear history" : "Stop recording", exact: true })
      .click();
    await expect(region.getByRole("alert")).toHaveText(
      clearing ? "Failed to clear DNS queries" : "Failed to change DNS recording",
    );
    await expect(region.getByRole("alert")).toHaveCount(1);
    await expect(region.locator("tbody tr")).toHaveCount(3);
  }
});

test("recording action morphs the circle into the stop square and back", async ({ page, dns }) => {
  await setup(page, dns);

  const changes: boolean[] = [];
  await page.route("**/api/v1/system/dns/capture", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "PUT, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const { enabled } = route.request().postDataJSON() as { enabled: boolean };
    changes.push(enabled);
    await route.fulfill({
      headers,
      json: {
        enabled,
        memory_limit: 1024 * 1024,
        memory_used: 0,
        count: 0,
        capacity: 1000,
      },
    });
  });

  const action = page.locator(".settings-page .context-add button");
  const outline = action.locator("svg rect.outline");
  await expect(action).toHaveAttribute("aria-label", "Start recording");
  await expect(action).toBeEnabled();
  await expect(outline).toHaveCount(1);
  await expect.poll(() => outline.evaluate((node) => getComputedStyle(node).rx)).toBe("10px");
  expect(await outline.evaluate((node) => getComputedStyle(node).transitionProperty)).toContain(
    "rx",
  );

  await action.click();
  await page
    .getByRole("dialog", { name: "Enable DNS recording?" })
    .getByRole("button", { name: "Start recording" })
    .click();
  await expect(action).toHaveAttribute("aria-label", "Stop recording");
  await expect(action.locator("svg")).toHaveClass(/stop/);
  await expect.poll(() => outline.evaluate((node) => getComputedStyle(node).rx)).toBe("2px");
  await expect.poll(() => outline.evaluate((node) => getComputedStyle(node).width)).toBe("18px");

  await expect(action).toBeEnabled();
  await action.click();
  await page
    .getByRole("dialog", { name: "Stop recording?" })
    .getByRole("button", { name: "Stop recording" })
    .click();
  await expect(action).toHaveAttribute("aria-label", "Start recording");
  await expect.poll(() => outline.evaluate((node) => getComputedStyle(node).rx)).toBe("10px");
  await expect.poll(() => outline.evaluate((node) => getComputedStyle(node).width)).toBe("20px");
  expect(changes).toEqual([true, false]);

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await outline.evaluate((node) => getComputedStyle(node).transitionDuration)).toBe("0s");
});

test("DNS adds a draft silently and Groups can retry saving it after a conflict", async ({
  page,
  dns,
}) => {
  const group = {
    id: "abcd1234",
    name: "Office",
    interface: "eth0",
    enable: true,
    priority: 300,
    color: "#ffffff",
    rules: [],
  };
  const region = await setup(page, dns, [group]);
  await expect(page.locator("#save-settings")).toBeHidden();
  const saves: unknown[] = [];
  await page.route("**/groups?save=true", async (route) => {
    const payload = route.request().postDataJSON();
    saves.push(payload);
    if (saves.length === 1) await route.fulfill({ status: 409, json: { error: "conflict" } });
    else await route.fulfill({ json: payload });
  });
  await region.getByRole("button", { name: "Domain", exact: true }).click();
  const first = region.locator("tbody tr").first();
  await expect(first).toContainText("another.net");
  await first.getByRole("button", { name: "Add to group" }).click();
  const dialog = page.getByRole("dialog", { name: "Add rule to group" });
  const type = dialog.getByRole("button", { name: "Type", exact: true });
  const pattern = dialog.getByRole("textbox", { name: "Pattern" });
  await expect(pattern).toHaveValue("another.net");
  await expect(type).toHaveText("Domain");
  await expect(dialog.getByRole("group", { name: "Suggested namespaces" })).toHaveCount(0);
  await type.click();
  await page.getByRole("option", { name: "Namespace", exact: true }).click();
  await expect(type).toHaveText("Namespace");
  await expect(pattern).toHaveValue("another.net");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await first.getByRole("button", { name: "Add to group" }).click();
  await expect(type).toHaveText("Domain");
  await expect(pattern).toHaveValue("another.net");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(saves).toHaveLength(0);
  await expect(page.getByRole("button", { name: /^Save( Changes)?$/ })).toHaveCount(0);
  await expect(region.getByText("Groups have unsaved changes")).toHaveCount(0);
  await expect(page.getByText(/Rule added to/)).toHaveCount(0);
  await page.keyboard.press("Control+s");
  await page.getByRole("tab", { name: "Routing", exact: true }).click();
  const save = page.locator("#save-changes");
  await expect(save).toBeEnabled();
  expect(saves).toHaveLength(0);
  await save.click();
  await expect.poll(() => saves.length).toBe(1);
  await expect(save).toBeEnabled();
  expect(saves[0]).toMatchObject({
    groups: [
      { id: group.id, rules: [{ name: "", type: "domain", rule: "another.net", enable: true }] },
    ],
  });
  await page.keyboard.press("Control+s");
  await expect.poll(() => saves.length).toBe(2);
  await expect(save).toHaveAttribute("aria-busy", "false");
  await expect(save).toBeDisabled();
  expect(saves).toHaveLength(2);
  expect(saves[1]).toEqual(saves[0]);
});
