import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

type Match = {
  kind: "group" | "subscription";
  id: string;
  name: string;
  ruleId: string;
  ruleType: string;
  rule: string;
  domain: string;
};

type Entry = {
  id: number;
  retained_from?: number;
  time: number;
  client: string;
  network: string;
  name: string;
  type: string;
  rcode: string;
  answers: { name: string; type: string; value: string; ttl: number }[];
  droppedAAAA?: boolean;
  matches: Match[];
};

const EPOCH = "e2e00001";

const groups = [
  {
    id: "aaaa0001",
    name: "Broad",
    color: "#2196f3",
    interface: "eth0",
    enable: true,
    priority: 300,
    rules: [{ id: "a1000001", type: "namespace", rule: "example.com", enable: true }],
  },
  {
    id: "1a2b3c4e",
    name: "Google",
    color: "#4caf50",
    interface: "wlan0",
    enable: true,
    priority: 300,
    rules: [{ id: "b1000001", type: "wildcard", rule: "*google.com", enable: true }],
  },
];

const subscriptions = [
  {
    id: "5ab5c000",
    name: "Blocklist",
    interface: "eth0",
    enable: true,
    priority: 100,
    url: "https://lists.example/list.txt",
    lastUpdate: 1700000000,
    interval: 86400,
    rules: [{ enable: true, id: "5ab5c001", rule: "cdn.example.net", type: "namespace" }],
  },
];

const groupMatch = (index: number, domain: string): Match => {
  const group = groups[index];
  const rule = group.rules[0];
  return {
    kind: "group",
    id: group.id,
    name: group.name,
    ruleId: rule.id,
    ruleType: rule.type,
    rule: rule.rule,
    domain,
  };
};

const subscriptionMatch = (domain: string): Match => ({
  kind: "subscription",
  id: subscriptions[0].id,
  name: subscriptions[0].name,
  ruleId: subscriptions[0].rules[0].id,
  ruleType: subscriptions[0].rules[0].type,
  rule: subscriptions[0].rules[0].rule,
  domain,
});

let nextId = 1;
function entry(name: string, matches: Match[] = [], extra: Partial<Entry> = {}): Entry {
  return {
    id: nextId++,
    time: Date.UTC(2026, 11, 2, 12, 0, nextId),
    client: "192.168.1.10:53124",
    network: "udp",
    name,
    type: "A",
    rcode: "NOERROR",
    answers: [{ name, type: "A", value: `203.0.113.${nextId}`, ttl: 300 }],
    matches,
    ...extra,
  };
}

// Keep the connection open when testing resets delivered to other viewers.
async function liveStream(page: Page, snapshot: (cursor: string) => string) {
  const clients = new Set<ServerResponse>();
  const http = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Last-Event-ID");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(snapshot(String(req.headers["last-event-id"] ?? "")));
    clients.add(res);
    res.on("close", () => clients.delete(res));
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  page.context().once("close", () => {
    http.close();
    http.closeAllConnections();
  });
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/dns/journal`;
  await page.context().route("**/dns/journal", (route) => route.continue({ url }));
  return (data: string) => {
    for (const client of clients) client.write(data);
  };
}

type JournalServer = {
  /** Only an explicitly enabled server retains new entries. */
  push(...entries: Entry[]): void;
  drop(count: number): void;
  enabled: boolean;
  writes: ("start" | "stop" | "clear")[];
  reads: number;
  /** Last-Event-ID header of every connection, "" when absent. */
  requests: string[];
  authHeaders: (string | undefined)[];
  savedGroups: unknown;
  /** Matches the server reports for a name from now on, as its rematch on connect would. */
  rematch(name: string, matches: Match[]): void;
  /** Replaces the subscriptions the server returns, like a background auto-update does. */
  setSubscriptions(list: typeof subscriptions): void;
  subscriptionFetches: number;
};

const TAB_NAMES = {
  groups: "Groups",
  subscriptions: "Subscriptions",
  journal: "DNS queries",
};

const journalTab = (page: Page) =>
  page.getByRole("tablist", { name: "Settings" }).getByRole("tab", { name: "DNS queries" });

async function openTab(page: Page, tab: keyof typeof TAB_NAMES) {
  const main = tab === "journal" ? "Settings" : "Routing";
  const section = page.getByRole("tablist", { name: main, exact: true });
  const menuButton = page.locator(".mobile-dropdown-btn");
  await expect(menuButton).toBeAttached();
  if (!(await section.isVisible())) {
    if (await menuButton.isVisible()) await menuButton.click();
    await page.getByRole("tab", { name: main, exact: true }).click();
  }
  await section.getByRole("tab", { name: TAB_NAMES[tab], exact: true }).click();
}

async function saveFromGroups(page: Page, server: JournalServer) {
  await expect(page.getByRole("button", { name: /^Save( Changes)?$/ })).toHaveCount(0);
  await expect(page.getByText("Groups have unsaved changes")).toHaveCount(0);
  await expect(page.getByText(/Rule added to/)).toHaveCount(0);
  expect(server.savedGroups).toBeNull();
  await openTab(page, "groups");
  const save = page.locator("#save-changes");
  await expect(save).not.toHaveClass(/inactive/);
  await save.click();
  await expect.poll(() => server.savedGroups).not.toBeNull();
  await expect(save).toHaveClass(/inactive/);
}

/**
 * By default a connection ends after hello and the queued entries, exercising Last-Event-ID
 * on reconnect. Passing initial entries simulates a server where recording was already enabled.
 */
async function setup(
  page: Page,
  options: {
    initial?: Entry[];
    incompleteCapture?: boolean;
    status?: number;
    legacy?: boolean;
    live?: boolean;
    auth?: boolean;
    locale?: string;
    tab?: keyof typeof TAB_NAMES;
    groups?: typeof groups;
    subscriptions?: typeof subscriptions;
  } = {},
): Promise<JournalServer> {
  const server: JournalServer = {
    push: () => {},
    drop: () => {},
    enabled: options.initial !== undefined,
    writes: [],
    reads: 0,
    requests: [],
    authHeaders: [],
    savedGroups: null,
    rematch: () => {},
    setSubscriptions: () => {},
    subscriptionFetches: 0,
  };
  let subscriptionsData = structuredClone(options.subscriptions ?? subscriptions);
  server.setSubscriptions = (list) => (subscriptionsData = structuredClone(list));
  const capacity = 50000;
  let queue = [...(options.initial ?? [])];
  let epoch = EPOCH;
  let dropped = 0;
  const capture = () => ({
    enabled: server.enabled,
    capacity,
    count: queue.length,
    memory_limit: 1048576,
    memory_used: server.enabled ? 1048576 : 0,
    dropped,
  });
  const frame = (e: Entry) =>
    `id: ${epoch}:${e.id}\nevent: entry\ndata: ${JSON.stringify({ ...e, retained_from: queue[0].id, memory_used: capture().memory_used })}\n\n`;
  function snapshot(cursor: string) {
    const id = Number(cursor.split(":")[1]);
    const resumed = cursor.startsWith(`${epoch}:`) && id >= (queue[0]?.id ?? 1) - 1;
    const last = resumed ? id : 0;
    const hello = { ...capture(), size: capacity, resumed };
    return (
      `event: hello\ndata: ${JSON.stringify(hello)}\n\n` +
      queue
        .filter((e) => e.id > last)
        .map(frame)
        .join("")
    );
  }
  const broadcast = options.live ? await liveStream(page, snapshot) : undefined;
  server.push = (...entries) => {
    if (!server.enabled) return;
    const messages = entries.map((e) => {
      const retained = e.retained_from;
      if (retained !== undefined) queue = queue.filter((old) => old.id >= retained);
      queue.push(e);
      return frame(e);
    });
    broadcast?.(messages.join(""));
  };
  server.drop = (count) => {
    dropped += count;
    broadcast?.(`event: capture\ndata: ${JSON.stringify(capture())}\n\n`);
  };
  function reset() {
    epoch = crypto.randomUUID().slice(0, 8);
    queue = [];
    dropped = 0;
    broadcast?.(snapshot(""));
  }
  server.rematch = (name, matches) => {
    queue = queue.map((e) => (e.name === name ? { ...e, matches } : e));
  };

  await page.addInitScript(
    ({ auth, locale }) => {
      if (auth) localStorage.setItem("auth", JSON.stringify({ value: "test-token" }));
      if (locale) localStorage.setItem("locale", JSON.stringify({ value: locale }));
    },
    { auth: options.auth ?? false, locale: options.locale },
  );
  const context = page.context();
  await context.route("**/system/update**", (route) => route.fulfill({ json: { stage: "idle" } }));
  await context.route("**/auth", (route) =>
    route.fulfill({ json: { enabled: options.auth ?? false } }),
  );
  await context.route("**/interfaces", (route) =>
    route.fulfill({ json: { interfaces: [{ id: "eth0" }, { id: "wlan0" }] } }),
  );
  await context.route("**/groups?with_rules=true", (route) =>
    route.fulfill({ json: { groups: structuredClone(options.groups ?? groups) } }),
  );
  await context.route("**/groups?save=true", async (route) => {
    server.savedGroups = route.request().postDataJSON();
    await route.fulfill({ json: { status: "ok" } });
  });
  await context.route("**/subscriptions", (route) => {
    server.subscriptionFetches++;
    return route.fulfill({ json: { subscriptions: structuredClone(subscriptionsData) } });
  });
  await context.route("**/system/dns/capture", (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      server.reads++;
      if (options.legacy) return route.fulfill({ status: 404 });
      if (options.incompleteCapture) return route.fulfill({ json: { enabled: false, capacity } });
    } else {
      expect(request.method()).toBe("PUT");
      const body = request.postDataJSON();
      expect(body).toEqual({ enabled: expect.any(Boolean) });
      server.writes.push(body.enabled ? "start" : "stop");
      if (body.enabled !== server.enabled) {
        server.enabled = body.enabled;
        reset();
      }
    }
    return route.fulfill({ json: capture() });
  });
  await context.route("**/system/dns/queries", (route) => {
    expect(route.request().method()).toBe("DELETE");
    server.writes.push("clear");
    reset();
    return route.fulfill({ json: { ...capture(), cleared: true } });
  });
  if (!options.live)
    await context.route("**/dns/journal", async (route: Route) => {
      const headers = route.request().headers();
      const lastEventId = headers["last-event-id"] ?? "";
      server.requests.push(lastEventId);
      server.authHeaders.push(headers["authorization"]);
      if (options.status) {
        await route.fulfill({ status: options.status, json: { error: "refused" } });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body: snapshot(lastEventId),
      });
    });

  await page.goto("/");
  if (options.tab !== "groups") await openTab(page, options.tab ?? "journal");
  return server;
}

async function confirm(page: Page, action: "Start recording" | "Stop recording" | "Clear history") {
  await page.getByRole("button", { name: action, exact: true }).click();
  const name =
    action === "Start recording"
      ? "Enable DNS recording?"
      : action === "Stop recording"
        ? "Stop recording?"
        : "Clear history";
  const dialog = page.getByRole("dialog", { name, exact: true });
  await dialog.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}
const rows = (page: Page) => page.locator(".journal-page .entry");
const row = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByRole("button", { name, exact: true }) });

async function expectNoticeInHeader(page: Page, notice: Locator) {
  const header = page.locator(".journal-page thead");
  await expect(header.locator("button").and(notice)).toBeVisible();
  const headerBox = await header.boundingBox();
  const noticeBox = await notice.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(noticeBox).not.toBeNull();
  expect(noticeBox!.x).toBeGreaterThanOrEqual(headerBox!.x - 1);
  expect(noticeBox!.y).toBeGreaterThanOrEqual(headerBox!.y - 1);
  expect(noticeBox!.x + noticeBox!.width).toBeLessThanOrEqual(headerBox!.x + headerBox!.width + 1);
  expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(
    headerBox!.y + headerBox!.height + 1,
  );
  return headerBox!;
}

test.describe("DNS journal", () => {
  test.beforeEach(() => {
    nextId = 1;
  });

  test("shows the buffered queries newest first with the group they went to", async ({ page }) => {
    await setup(page, {
      initial: [
        entry("example.org"),
        entry("notagoogle.com", [groupMatch(0, "notagoogle.com"), groupMatch(1, "notagoogle.com")]),
        entry("www.cdn.example.net", [subscriptionMatch("www.cdn.example.net")]),
      ],
    });

    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).locator(".name")).toHaveText([
      "www.cdn.example.net",
      "notagoogle.com",
      "example.org",
    ]);

    const routed = row(page, "notagoogle.com");
    // The last matched rule set wins; the overridden one is counted next to it.
    await expect(routed.locator(".result .match")).toHaveText("Google");
    await expect(routed.getByRole("button", { name: "Add to group" })).toHaveCount(0);
    await expect(routed.locator(".result .more")).toHaveText("+1");
    await expect(row(page, "www.cdn.example.net").locator(".result .match")).toHaveText(
      "Blocklist",
    );
    const add = row(page, "example.org").getByRole("button", { name: "Add to group" });
    await expect(add).toBeVisible();
    await expect(add).toHaveText("");
    await add.hover();
    await expect(page.getByRole("tooltip")).toHaveText("Add to group");
  });

  test("details show the answers and the overridden rule sets", async ({ page }) => {
    await setup(page, {
      initial: [
        entry(
          "notagoogle.com",
          [groupMatch(0, "notagoogle.com"), groupMatch(1, "notagoogle.com")],
          {
            answers: [
              { name: "notagoogle.com", type: "CNAME", value: "edge.example.net", ttl: 30 },
              { name: "edge.example.net", type: "A", value: "203.0.113.7", ttl: 60 },
            ],
          },
        ),
        entry("gone.example.org", [], { rcode: "NXDOMAIN", answers: [] }),
        entry("v6.example.org", [], { type: "AAAA", answers: [], droppedAAAA: true }),
      ],
    });

    const routed = row(page, "notagoogle.com");
    await expect
      .poll(() =>
        routed.locator(".name").evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          return hit === el || el.contains(hit);
        }),
      )
      .toBe(true);
    await expect(routed.getByRole("cell")).toHaveCount(4);
    await expect(routed).not.toContainText("IPv4");
    await routed.locator(".result .more").click();
    const details = page.locator(".journal-page .details");
    await expect(routed).not.toContainText("UDP");
    await expect(details).toContainText("UDP");
    await expect(details.locator("dt").first()).toHaveText("Domain");
    await expect(details.locator("dd").first()).toHaveText("notagoogle.com");
    await expect(details.locator("dt").nth(1)).toHaveText("Client");
    await expect(details.locator(".query-type")).toHaveText("IPv4 (A)");
    await expect(details.locator(".raw-query time")).toHaveText(/^\d{2}:\d{2}:\d{2}\.\d{3}$/);
    await expect(details.getByRole("button", { name: "Add to group", exact: true })).toBeVisible();
    await expect(details.locator(".answers li")).toHaveCount(2);
    await expect(details.locator(".answers")).toContainText("edge.example.net");
    const matches = details.locator(".matches li");
    await expect(matches).toHaveCount(2);
    await expect(matches.nth(0)).toContainText("Google");
    await expect(matches.nth(0)).toContainText("*google.com");
    await expect(matches.nth(0).locator(".verdict")).toHaveText("applied");
    await expect(matches.nth(1)).toContainText("Broad");
    await expect(matches.nth(1).locator(".verdict")).toHaveText("overridden");
    await expect(matches.nth(1).locator(".match")).toHaveClass(/struck/);

    await expect(row(page, "gone.example.org").locator(".rcode")).toHaveText("NXDOMAIN");
    await row(page, "v6.example.org").locator(".name").click();
    await expect(page.locator(".journal-page .details")).toHaveCount(2);
    await expect(page.locator(".journal-page .details").first()).toContainText(
      "AAAA records were dropped",
    );

    await expect(details.first().locator(".query-type")).toHaveText("IPv6 (AAAA)");
    await row(page, "v6.example.org").locator(".row").click();
    await expect(details).toHaveCount(1);
    await routed.locator(".row").click();
    await expect(details).toHaveCount(0);
  });

  test("shows TXT answers and PTR requests without a response", async ({ page }) => {
    const reverse = "1.0.0.127.in-addr.arpa";
    await setup(page, {
      initial: [
        entry("txt.example", [], {
          type: "TXT",
          answers: [{ name: "txt.example", type: "TXT", value: "test record", ttl: 60 }],
        }),
        entry(reverse, [], { type: "PTR", rcode: "NO_RESPONSE", answers: [] }),
      ],
    });
    const ptr = row(page, reverse);
    await expect(ptr.locator(".rcode")).toHaveText("NO_RESPONSE");
    await ptr.locator(".row").click();
    await row(page, "txt.example").locator(".row").click();
    const details = page.locator(".journal-page .details");
    await expect(details.locator(".query-type")).toHaveText(["PTR", "TXT"]);
    await expect(details.first()).toContainText("NO_RESPONSE");
    await expect(details.last().locator(".answer-value")).toHaveText("test record");
  });

  test("jumps to the matched rule in a group", async ({ page }) => {
    await setup(page, {
      tab: "subscriptions",
      initial: [entry("notagoogle.com", [groupMatch(1, "notagoogle.com")])],
    });
    await openTab(page, "journal");
    await row(page, "notagoogle.com").locator(".result .match").click();

    await expect(page.getByRole("tab", { name: "Routing" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tab", { name: "Groups" })).toHaveAttribute("data-state", "active");
    const rule = page.locator('.rule[data-group-uuid="1a2b3c4e"][data-uuid="b1000001"]');
    await expect(rule).toBeVisible();
    await expect(rule).toHaveAttribute("data-duplicate-highlighted", "true");
  });

  test("jumps to the matched rule in a subscription", async ({ page }) => {
    await setup(page, {
      initial: [entry("www.cdn.example.net", [subscriptionMatch("www.cdn.example.net")])],
    });
    await row(page, "www.cdn.example.net").locator(".result .match").click();

    await expect(page.getByRole("tab", { name: "Routing" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tab", { name: "Subscriptions" })).toHaveAttribute(
      "data-state",
      "active",
    );
    const rule = page.locator('.subscription-rule[data-uuid="5ab5c001"]');
    await expect(rule).toBeVisible();
    await expect(rule).toHaveAttribute("data-focused", "true");
  });

  test("finds a subscription rule that a background update added after the page loaded", async ({
    page,
  }) => {
    const before = [{ ...subscriptions[0], rules: [] }];
    const server = await setup(page, {
      subscriptions: before,
      initial: [entry("www.cdn.example.net", [subscriptionMatch("www.cdn.example.net")])],
    });
    await expect(rows(page)).toHaveCount(1);
    await expect.poll(() => server.subscriptionFetches).toBe(1);

    server.setSubscriptions(subscriptions);
    await row(page, "www.cdn.example.net").locator(".result .match").click();

    await expect(page.getByRole("tab", { name: "Subscriptions" })).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(page.locator('.subscription-rule[data-uuid="5ab5c001"]')).toHaveAttribute(
      "data-focused",
      "true",
    );
    expect(server.subscriptionFetches).toBe(2);
  });

  test("a late journal lookup keeps the user's newer selection in Routing", async ({ page }) => {
    const domain = "www.cdn.example.net";
    await setup(page, {
      subscriptions: [],
      initial: [entry(domain, [subscriptionMatch(domain)])],
    });
    const empty = page.getByText("No subscriptions yet");
    await expect(empty).toHaveCount(1);
    let pending: Route | undefined;
    await page.route(
      "**/subscriptions",
      (route) => {
        pending = route;
      },
      { times: 1 },
    );
    await row(page, domain).locator(".result .match").click();
    await expect.poll(() => Boolean(pending)).toBe(true);
    await openTab(page, "groups");
    await pending!.fulfill({ json: { subscriptions } });
    // The editor received the rule, but the pending jump is no longer relevant.
    await expect(empty).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Groups", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("does not reload subscriptions over unsaved edits", async ({ page }) => {
    const server = await setup(page, {
      tab: "subscriptions",
      subscriptions: [{ ...subscriptions[0], rules: [] }],
      initial: [entry("www.cdn.example.net", [subscriptionMatch("www.cdn.example.net")])],
    });
    await page.locator(".subscription-url-input").first().fill("https://edited.example/list.txt");
    server.setSubscriptions(subscriptions);

    await openTab(page, "journal");
    await row(page, "www.cdn.example.net").locator(".result .match").click();

    await expect(page.getByText("save their changes or reload the page")).toBeVisible();
    await expect(journalTab(page)).toHaveAttribute("aria-selected", "true");
    expect(server.subscriptionFetches).toBe(1);
    await openTab(page, "subscriptions");
    await expect(page.locator(".subscription-url-input").first()).toHaveValue(
      "https://edited.example/list.txt",
    );
  });

  test("warns when a subscription rule left the list", async ({ page }) => {
    await setup(page, {
      subscriptions: [{ ...subscriptions[0], rules: [] }],
      initial: [entry("www.cdn.example.net", [subscriptionMatch("www.cdn.example.net")])],
    });
    await row(page, "www.cdn.example.net").locator(".result .match").click();
    await expect(page.getByText("The rule is no longer there")).toBeVisible();
    await expect(journalTab(page)).toHaveAttribute("aria-selected", "true");
  });

  test("warns when the matched rule is gone", async ({ page }) => {
    const stale = { ...groupMatch(1, "old.google.com"), ruleId: "deadbeef" };
    await setup(page, { initial: [entry("old.google.com", [stale])] });
    await row(page, "old.google.com").locator(".result .match").click();

    await expect(page.getByText("The rule is no longer there")).toBeVisible();
    await expect(journalTab(page)).toHaveAttribute("aria-selected", "true");
  });

  test("an empty group list disables adding without opening a dialog", async ({ page }) => {
    await setup(page, { groups: [], initial: [entry("example.org")] });
    const add = row(page, "example.org").getByRole("button", { name: "Add to group" });
    await expect(add).toBeDisabled();
    await add.hover();
    await expect(page.getByRole("tooltip")).toHaveText("No groups yet");
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".details")).toHaveCount(0);
  });

  test("adds a rule for an unmatched query to a group", async ({ page }) => {
    const server = await setup(page, { initial: [entry("www.news.example.org")] });
    await expect(page.getByRole("button", { name: "Save Changes" })).toHaveCount(0);

    await row(page, "www.news.example.org").locator("button.add").click();
    const dialog = page.locator("[data-dialog-content]");
    await expect(dialog).toBeVisible();
    const pattern = dialog.getByRole("textbox", { name: "Pattern" });
    const type = dialog.getByRole("button", { name: "Type", exact: true });
    await expect(pattern).toHaveValue("www.news.example.org");
    await expect(pattern).toBeFocused();
    await expect(type).toHaveText("Domain");
    const suggestions = dialog.getByRole("group", { name: "Suggested namespaces" });
    await expect(suggestions.getByRole("button")).toHaveText(["news.example.org", "example.org"]);
    await expect(suggestions.getByRole("button", { pressed: true })).toHaveCount(0);
    await type.click();
    await expect(page.getByRole("option")).toHaveText(["Namespace", "Wildcard", "Domain"]);
    await page.keyboard.press("Escape");
    await expect(type).toBeFocused();
    await type.click();
    await page.getByRole("option", { name: "Wildcard", exact: true }).click();
    await expect(pattern).toHaveValue("*www.news.example.org");
    const parent = suggestions.getByRole("button", { name: "example.org", exact: true });
    await parent.press("Enter");
    await expect(pattern).toHaveValue("example.org");
    await expect(type).toHaveText("Namespace");
    await expect(parent).toHaveAttribute("aria-pressed", "true");
    await expect(parent).toHaveCSS("border-top-style", "dashed");
    await type.click();
    await page.getByRole("option", { name: "Wildcard", exact: true }).click();
    await expect(pattern).toHaveValue("*example.org");
    await expect(parent).toHaveAttribute("aria-pressed", "false");

    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row(page, "www.news.example.org").locator("button.match")).toHaveText("Broad");
    await expect(row(page, "www.news.example.org").locator("button.add")).toHaveCount(0);

    await saveFromGroups(page, server);
    const saved = server.savedGroups as { groups: typeof groups };
    expect(saved.groups[0].rules[0]).toMatchObject({ type: "wildcard", rule: "*example.org" });
  });

  test("a journal namespace immediately links to the draft and follows edits", async ({ page }) => {
    const name = "cdn.assets.test";
    const other = "img.assets.test";
    const existing = "www.assets.test";
    const server = await setup(page, {
      initial: [
        entry(name),
        entry(other),
        entry("notassets.test"),
        entry(existing, [groupMatch(1, existing)]),
      ],
    });
    const first = row(page, name);
    await first.locator("button.add").click();
    const dialog = page.getByRole("dialog", { name: "Add rule to group" });
    await dialog.getByRole("button", { name: "assets.test", exact: true }).click();
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    const badge = first.locator("button.match");
    await expect(badge).toHaveText("Broad");
    await expect(row(page, other).locator("button.match")).toHaveText("Broad");
    await expect(row(page, existing).locator("button.match")).toHaveText("Google");
    await expect(row(page, "notassets.test").locator("button.add")).toBeVisible();
    await first.locator(".row").click();
    await expect(page.locator(".details")).not.toContainText("No group matched");
    await page.getByRole("searchbox").fill("broad");
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole("searchbox").fill("");
    await page.locator(".filter [data-select-trigger]").click();
    await page.getByRole("option", { name: "Routed to a group" }).click();
    await expect(rows(page)).toHaveCount(3);
    await page.locator(".filter [data-select-trigger]").click();
    await page.getByRole("option", { name: "All queries" }).click();
    await badge.click();
    const rule = page.locator('.rule[data-duplicate-highlighted="true"] .pattern-input');
    await expect(rule).toHaveValue("assets.test");
    await rule.fill("elsewhere.test");
    await openTab(page, "journal");
    await expect(first.locator("button.add")).toBeVisible();
    await expect(row(page, other).locator("button.add")).toBeVisible();
    expect(server.savedGroups).toBeNull();
  });

  test("mobile namespace suggestions include aliases and leave the pattern editable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const name = "telemetry.device-with-a-long-name.home-network.example.net";
    const server = await setup(page, {
      initial: [
        entry(name, [], {
          answers: [{ name, type: "CNAME", value: "edge.cdn.example.org.", ttl: 60 }],
        }),
      ],
    });
    await rows(page).locator(".add").click();
    const dialog = page.getByRole("dialog", { name: "Add rule to group" });
    const pattern = dialog.getByRole("textbox", { name: "Pattern" });
    await expect(pattern).toHaveValue(name);
    const suggestions = dialog.getByRole("group", { name: "Suggested namespaces" });
    await expect(suggestions).toBeInViewport();
    expect(await suggestions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const alias = suggestions.getByRole("button", { name: "cdn.example.org", exact: true });
    await alias.click();
    await expect(pattern).toHaveValue("cdn.example.org");
    await expect(alias).toHaveAttribute("aria-pressed", "true");
    await pattern.fill("custom.example.org");
    await expect(alias).toHaveAttribute("aria-pressed", "false");
    await expect(dialog.getByRole("button", { name: "Type" })).toHaveText("Namespace");
    await pattern.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(rows(page).locator("button.add")).toBeVisible();
    await saveFromGroups(page, server);
    const saved = server.savedGroups as { groups: typeof groups };
    expect(saved.groups[0].rules[0]).toMatchObject({
      type: "namespace",
      rule: "custom.example.org",
    });
  });

  test("after a reload the history shows the groups the server matched again", async ({ page }) => {
    const server = await setup(page, { initial: [entry("p2p-fra1.discovery.steamserver.net")] });
    const steam = () => row(page, "p2p-fra1.discovery.steamserver.net");

    await steam().locator("button.add").click();
    const dialog = page.locator("[data-dialog-content]");
    await dialog.getByRole("button", { name: "steamserver.net", exact: true }).click();
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await saveFromGroups(page, server);
    const saved = server.savedGroups as { groups: typeof groups };
    expect(saved.groups[0].rules[0]).toMatchObject({ type: "namespace", rule: "steamserver.net" });

    // Keep the local link for the current session until the server reports a match.
    await openTab(page, "journal");
    await expect(steam().getByRole("button", { name: "Broad", exact: true })).toBeVisible();

    // A new connection replays the buffer with groups matched against the current rules.
    server.rematch("p2p-fra1.discovery.steamserver.net", [
      { ...groupMatch(0, "p2p-fra1.discovery.steamserver.net"), rule: "steamserver.net" },
    ]);
    await page.reload();
    await expect(journalTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(steam().locator(".result .match")).toHaveText("Broad");
    await expect(steam().locator("button.add")).toHaveCount(0);

    // And back: the rule is deleted, the history follows after the next reload.
    server.rematch("p2p-fra1.discovery.steamserver.net", []);
    await page.reload();
    await expect(journalTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(steam().locator("button.add")).toBeVisible();
    await expect(steam().locator(".result .match")).toHaveCount(0);
  });

  test("a matched query keeps its rule badge and offers another group in details", async ({
    page,
  }) => {
    await setup(page, { initial: [entry("mail.google.com", [groupMatch(1, "mail.google.com")])] });
    const matched = row(page, "mail.google.com");
    await matched.getByRole("button", { name: "mail.google.com", exact: true }).click();
    const details = page.locator(".journal-page .details");
    await expect(details).toBeVisible();
    await expect(matched.getByRole("button", { name: "Add to group", exact: true })).toHaveCount(0);
    await expect(details.getByRole("button", { name: "Add to group", exact: true })).toBeVisible();
    await matched.getByRole("button", { name: "Google", exact: true }).click();
    await expect(page.locator('.rule[data-uuid="b1000001"]')).toHaveAttribute(
      "data-duplicate-highlighted",
      "true",
    );
  });

  test("warns that an earlier group stays overridden at equal priority", async ({ page }) => {
    await setup(page, { initial: [entry("mail.google.com", [groupMatch(1, "mail.google.com")])] });

    await row(page, "mail.google.com")
      .getByRole("button", { name: "mail.google.com", exact: true })
      .click();
    await page
      .locator(".journal-page .details")
      .getByRole("button", { name: "Add to group", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Add rule to group", exact: true });
    await expect(dialog.getByRole("button", { name: "Group", exact: true })).toHaveText("Broad");
    await expect(dialog.getByRole("status")).toContainText("Google");

    await dialog.getByRole("button", { name: "Group", exact: true }).click();
    await page.getByRole("option", { name: "Google", exact: true }).click();
    await expect(dialog.getByRole("status")).toHaveCount(0);
  });

  test("warns by priority before the order of the groups", async ({ page }) => {
    const [broad, google] = groups;
    await setup(page, {
      initial: [entry("mail.google.com", [groupMatch(0, "mail.google.com")])],
      groups: [{ ...broad, priority: 301 }, google],
    });

    await row(page, "mail.google.com")
      .getByRole("button", { name: "mail.google.com", exact: true })
      .click();
    await page
      .locator(".journal-page .details")
      .getByRole("button", { name: "Add to group", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Add rule to group", exact: true });
    await expect(dialog.getByRole("button", { name: "Group", exact: true })).toHaveText("Broad");
    await expect(dialog.getByRole("status")).toHaveCount(0);

    // Google is lower in the list, but its priority is lower too.
    await dialog.getByRole("button", { name: "Group", exact: true }).click();
    await page.getByRole("option", { name: "Google", exact: true }).click();
    await expect(dialog.getByRole("status")).toContainText("Broad");
  });

  for (const [priority, warnings] of [
    [300, 0],
    [301, 1],
  ]) {
    test(`a subscription with priority ${priority} ${warnings ? "stays above" : "yields to"} the group`, async ({
      page,
    }) => {
      await setup(page, {
        initial: [entry("cdn.example.net", [subscriptionMatch("cdn.example.net")])],
        subscriptions: [{ ...subscriptions[0], priority }],
      });

      await row(page, "cdn.example.net")
        .getByRole("button", { name: "cdn.example.net", exact: true })
        .click();
      await page
        .locator(".journal-page .details")
        .getByRole("button", { name: "Add to group", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Add rule to group", exact: true });
      await expect(dialog.getByRole("textbox", { name: "Pattern", exact: true })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Group", exact: true })).toHaveText("Broad");
      await expect(dialog.getByRole("status")).toHaveCount(warnings);
      if (warnings) await expect(dialog.getByRole("status")).toContainText("Blocklist");
    });
  }

  test("rejects an invalid pattern", async ({ page }) => {
    await setup(page, { initial: [entry("example.org")] });
    await row(page, "example.org").locator("button.add").click();
    const dialog = page.locator("[data-dialog-content]");
    await dialog.locator("#journal-rule-pattern").fill("bad pattern!");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#journal-rule-pattern")).toHaveClass(/invalid/);
  });

  test("receives new queries live and resumes with Last-Event-ID", async ({ page }) => {
    const server = await setup(page, { initial: [entry("first.example.org")] });
    await expect(rows(page)).toHaveCount(1);

    server.push(entry("second.example.org"), entry("third.example.org"));
    await expect(rows(page).locator(".name")).toHaveText(
      ["third.example.org", "second.example.org", "first.example.org"],
      { timeout: 10_000 },
    );

    // The first connection is fresh, every later one resumes after the last entry it got.
    expect(server.requests[0]).toBe("");
    expect(server.requests.slice(1)).toContain(`${EPOCH}:1`);
    await expect.poll(() => server.requests.at(-1)).toBe(`${EPOCH}:3`);
    // Reconnects must not duplicate rows.
    await page.waitForTimeout(1500);
    await expect(rows(page)).toHaveCount(3);
  });

  for (const width of [1280, 390]) {
    test(`holds new queries while paused without shifting the list (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const server = await setup(page, { initial: [entry("first.example.org")] });
      await expect(rows(page)).toHaveCount(1);

      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(page.getByRole("button", { name: "Resume", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      const toolbar = page.locator(".journal-page .dns-toolbar");
      await expect(toolbar.getByRole("status")).toHaveText(
        "Viewing is paused; recording continues.",
      );
      const heldRow = row(page, "first.example.org");
      await page.evaluate(() => document.fonts.ready);
      const before = await heldRow.boundingBox();
      const headerBefore = await page.locator(".journal-page thead").boundingBox();
      expect(before).not.toBeNull();
      expect(headerBefore).not.toBeNull();
      server.push(entry("held.example.org"));

      const pill = page.getByRole("button", { name: "Resume: 1", exact: true });
      await expect(pill).toBeVisible({ timeout: 10_000 });
      await expect(rows(page)).toHaveCount(1);
      const after = await heldRow.boundingBox();
      const pillBox = await pill.boundingBox();
      const toolbarBox = await toolbar.boundingBox();
      expect(after).not.toBeNull();
      expect(pillBox).not.toBeNull();
      expect(toolbarBox).not.toBeNull();
      expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
      expect(pillBox!.y).toBeGreaterThanOrEqual(toolbarBox!.y + toolbarBox!.height);
      expect(pillBox!.y + pillBox!.height).toBeLessThanOrEqual(after!.y + 1);
      const headerAfter = await expectNoticeInHeader(page, pill);
      expect(Math.abs(headerAfter.height - headerBefore!.height)).toBeLessThanOrEqual(1);

      await pill.click();
      await expect(pill).toBeHidden();
      await expect(rows(page).first().locator(".name")).toHaveText("held.example.org");
      await expect(page.getByRole("button", { name: "Pause", exact: true })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });
  }

  test("filters by text and by whether a group matched", async ({ page }) => {
    await setup(page, {
      initial: [
        entry("example.org", [], { client: "192.168.1.20:4000" }),
        entry("notagoogle.com", [groupMatch(1, "notagoogle.com")]),
        entry("www.example.com", [groupMatch(0, "www.example.com")]),
      ],
    });
    await expect(rows(page)).toHaveCount(3);

    const search = page.getByPlaceholder("Domain, client, IP or group...");
    await search.fill("google");
    await expect(rows(page).locator(".name")).toHaveText(["notagoogle.com"]);
    await search.fill("192.168.1.20");
    await expect(rows(page).locator(".name")).toHaveText(["example.org"]);
    await search.fill("nothing-like-this");
    await expect(page.getByText("No matching DNS queries")).toBeVisible();
    await search.fill("");

    await page.locator(".filter [data-select-trigger]").click();
    await page.getByRole("option", { name: "Without a group" }).click();
    await expect(rows(page).locator(".name")).toHaveText(["example.org"]);
    await page.locator(".filter [data-select-trigger]").click();
    await page.getByRole("option", { name: "Routed to a group" }).click();
    await expect(rows(page)).toHaveCount(2);
  });

  test("clearing history requires consent and keeps recording across reloads", async ({ page }) => {
    const server = await setup(page, { initial: [entry("first.example.org")] });
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Clear history" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    expect(server.writes).toEqual([]);
    await expect(rows(page)).toHaveCount(1);
    await confirm(page, "Clear history");
    await expect(rows(page)).toHaveCount(0);
    expect(server.writes).toEqual(["clear"]);
    expect(server.enabled).toBe(true);

    server.push(entry("after.example.org"));
    await page.reload();
    await expect(rows(page).locator(".name")).toHaveText(["after.example.org"], {
      timeout: 10_000,
    });
  });

  test("the journal toolbar exports and reopens the config on mobile", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page, { initial: [entry("example.org")] });
    await expect(rows(page)).toHaveCount(1);
    const settings = page.getByRole("tabpanel", { name: "Settings", exact: true });
    const downloading = page.waitForEvent("download");
    await settings.getByRole("button", { name: "Export Config" }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe("config.mtrickle");
    const path = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(path);

    const choosing = page.waitForEvent("filechooser");
    await settings.getByRole("button", { name: "Import Config" }).click();
    const chooser = await choosing;
    await chooser.setFiles(path);
    const dialog = page.getByRole("dialog", { name: "Import Config" });
    await expect(dialog.getByText("Broad", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Blocklist", { exact: true })).toBeVisible();
  });

  test("only the stream pauses outside Settings and resumes from the last entry", async ({
    page,
  }) => {
    await page.clock.install();
    const server = await setup(page, { tab: "groups", initial: [entry("first.org")] });
    await expect(page.getByRole("tab", { name: "Groups" })).toHaveAttribute("data-state", "active");
    await page.clock.fastForward(1500);
    expect(server.reads).toBe(0);
    expect(server.requests).toHaveLength(0);

    await openTab(page, "journal");
    await expect(rows(page).locator(".name")).toHaveText(["first.org"]);

    await openTab(page, "groups");
    await expect(journalTab(page)).toBeHidden();
    const count = server.requests.length;
    server.push(entry("second.org"));
    await page.clock.fastForward(3000);
    expect(server.requests).toHaveLength(count);

    await openTab(page, "journal");
    await expect(rows(page).locator(".name")).toHaveText(["second.org", "first.org"]);
    expect(server.requests[count]).toBe(`${EPOCH}:1`);
    expect(server.writes).toEqual([]);
  });

  test("sends the auth token", async ({ page }) => {
    const server = await setup(page, { auth: true, initial: [entry("example.org")] });
    await expect(rows(page)).toHaveCount(1);
    expect(server.authHeaders[0]).toBe("Bearer test-token");
  });

  test("never opens the stream with an incomplete capture status", async ({ page }) => {
    const server = await setup(page, { incompleteCapture: true });
    await expect(page.getByText("Failed to load DNS queries")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start recording" })).toBeDisabled();
    expect(server.reads).toBeGreaterThan(0);
    expect(server.requests).toEqual([]);
    expect(server.writes).toEqual([]);
  });

  test("tells that too many journals are open", async ({ page }) => {
    await setup(page, { status: 429, initial: [] });
    await expect(page.getByText("Too many open journals")).toBeVisible();
  });

  test("stays in connecting state until the first stream succeeds", async ({ page }) => {
    await setup(page, { status: 503, initial: [] });
    await expect(page.getByText("Connecting...", { exact: true })).toBeVisible();
    await expect(page.getByText("No DNS queries captured yet")).toHaveCount(0);
  });

  test("a legacy server must not receive an implicit recording subscription", async ({ page }) => {
    const server = await setup(page, { legacy: true });
    await expect(page.locator(".journal-page").getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start recording" })).toBeDisabled();
    expect(server.reads).toBeGreaterThan(0);
    expect(server.requests).toEqual([]);
    expect(server.writes).toEqual([]);
  });

  test("visiting DNS and cancelling consent leave recording off", async ({ page }) => {
    const server = await setup(page, { live: true });
    const off = page.locator(".journal-page").getByRole("status");
    await expect(off.getByText("DNS recording is off", { exact: true })).toBeVisible();
    await expect(off).toHaveAttribute("data-variant", "empty");
    await expect(off).toContainText("No DNS history is collected until you start recording.");
    const start = page
      .locator(".settings-toolbar")
      .getByRole("button", { name: "Start recording", pressed: false });
    await expect(start).toHaveText("");
    await start.click();
    const dialog = page.getByRole("dialog", { name: "Enable DNS recording?", exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("up to 1 MiB of RAM");
    await expect(dialog).toContainText("Recording continues after closing this page");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(start).toBeFocused();
    await start.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
    server.push(entry("ignored.org"));
    await page.reload();
    await expect(off.getByText("DNS recording is off")).toBeVisible();
    expect(server.enabled).toBe(false);
    expect(server.writes).toEqual([]);
    await confirm(page, "Start recording");
    await expect(page.getByText("No DNS queries captured yet")).toBeVisible();
    expect(server.writes).toEqual(["start"]);
    server.push(entry("recorded.org"));
    await expect(rows(page).locator(".name")).toHaveText(["recorded.org"]);
    await page.reload();
    await expect(rows(page).locator(".name")).toHaveText(["recorded.org"]);
    expect(server.writes).toEqual(["start"]);
  });

  test("byte eviction trims previous rows and a burst of held arrivals", async ({ page }) => {
    const server = await setup(page, {
      live: true,
      initial: [entry("one.org"), entry("two.org")],
    });
    const domains = rows(page).locator(".name");
    await expect(domains).toHaveText(["two.org", "one.org"]);
    server.push(entry("three.org", [], { retained_from: 2 }));
    await expect(domains).toHaveText(["three.org", "two.org"]);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    server.push(entry("four.org"), entry("five.org", [], { retained_from: 5 }), entry("six.org"));
    const resume = page.getByRole("button", { name: "Resume: 2", exact: true });
    await expect(resume).toBeVisible();
    await expect(domains).toHaveText(["three.org", "two.org"]);
    await resume.click();
    await expect(domains).toHaveText(["six.org", "five.org"]);
    await page.reload();
    await expect(domains).toHaveText(["six.org", "five.org"]);
  });

  test("dropped counts update without an entry and reset with the recording", async ({ page }) => {
    const server = await setup(page, { live: true, initial: [entry("kept.org")] });
    const count = page.locator(".journal-page .dropped-count");
    await expect(rows(page)).toHaveCount(1);
    server.drop(3);
    await expect(count).toHaveText("Queries not recorded: 3");
    await expect(rows(page)).toHaveCount(1);
    await page.reload();
    await expect(count).toHaveText("Queries not recorded: 3");
    await confirm(page, "Clear history");
    await expect(count).toHaveCount(0);
    await expect(page.getByText("No DNS queries captured yet")).toBeVisible();
    server.push(entry("after.org"));
    await expect(rows(page).locator(".name")).toHaveText(["after.org"]);
    server.drop(1);
    await expect(count).toHaveText("Queries not recorded: 1");
    await confirm(page, "Stop recording");
    server.push(entry("ignored.org"));
    await page.reload();
    await expect(page.getByText("DNS recording is off")).toBeVisible();
    await confirm(page, "Start recording");
    await expect(page.getByText("No DNS queries captured yet")).toBeVisible();
    await expect(count).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
  });

  test("other viewers follow start, clear and stop, including held rows", async ({
    page,
    context,
  }) => {
    const server = await setup(page, { live: true });
    const other = await context.newPage();
    await other.goto("/");
    await openTab(other, "journal");
    await expect(other.getByText("DNS recording is off")).toBeVisible();
    await confirm(page, "Start recording");
    await expect(
      other.getByRole("button", { name: "Stop recording", pressed: true }),
    ).toBeVisible();
    server.push(entry("first.org"));
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(other)).toHaveCount(1);
    await other.getByRole("button", { name: "Pause", exact: true }).click();
    server.push(entry("held.org"));
    await expect(other.getByRole("button", { name: "Resume: 1", exact: true })).toBeVisible();
    await confirm(page, "Clear history");
    await expect(other.getByText("No DNS queries captured yet")).toBeVisible();
    await expect(other.getByRole("button", { name: "Resume: 1", exact: true })).toHaveCount(0);
    await expect(rows(other)).toHaveCount(0);
    server.push(entry("after.org"));
    await expect(rows(page).locator(".name")).toHaveText(["after.org"]);
    const stop = page.getByRole("button", { name: "Stop recording", pressed: true });
    await expect(stop).toHaveText("");
    await stop.click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    expect(server.writes).toEqual(["start", "clear"]);
    await expect(rows(page)).toHaveCount(1);
    await confirm(page, "Stop recording");
    for (const viewer of [page, other]) {
      await expect(viewer.getByText("DNS recording is off")).toBeVisible();
      await expect(rows(viewer)).toHaveCount(0);
      await expect(viewer.getByRole("searchbox")).toHaveCount(0);
    }
    expect(server.writes).toEqual(["start", "clear", "stop"]);
    expect(server.enabled).toBe(false);
    server.push(entry("ignored.org"));
    await other.reload();
    await expect(other.getByText("DNS recording is off")).toBeVisible();
    await confirm(other, "Start recording");
    await expect(page.getByText("No DNS queries captured yet")).toBeVisible();
    expect(server.writes).toEqual(["start", "clear", "stop", "start"]);
    await other.close();
  });

  for (const action of ["Clear history", "Stop recording"] as const) {
    test(`a failed ${action} preserves existing rows and the recording state`, async ({ page }) => {
      const server = await setup(page, { live: true, initial: [entry("kept.org")] });
      await expect(rows(page)).toHaveCount(1);
      await page.route("**/system/dns/*", (route) =>
        route.request().method() === "GET"
          ? route.fallback()
          : route.fulfill({ status: 500, json: { error: "refused" } }),
      );
      await confirm(page, action);
      await expect(page.locator(".journal-page").getByRole("alert")).toBeVisible();
      await expect(rows(page).locator(".name")).toHaveText(["kept.org"]);
      await expect(
        page.getByRole("button", { name: "Stop recording", pressed: true }),
      ).toBeEnabled();
      expect(server.enabled).toBe(true);
    });
  }

  test("dates follow the latest query per domain on mobile without extra rows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const midnight = await page.evaluate(() => new Date(2026, 11, 24).getTime());
    await setup(page, {
      initial: [
        entry("alpha.org", [], { time: midnight - 2000 }),
        entry("beta.org", [], { time: midnight - 1000 }),
        entry("alpha.org", [], { time: midnight }),
        entry("gamma.org", [], { time: midnight + 1000 }),
      ],
    });
    const table = page.getByRole("table", { name: "DNS query results" });
    const times = table.locator(".timestamp-value");
    const date = table.getByRole("button", { name: "Time", exact: true });
    await expect(date).toHaveText("12/24/2026");
    await expect(times.locator(".date")).toHaveText(["12/23/2026"]);
    await page.evaluate(() => document.fonts.ready);
    const sortPositions = () =>
      table
        .getByRole("button", { name: /^(Time|Domain)$/ })
        .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().x));
    const individual = await sortPositions();
    await page.getByRole("button", { name: "Group by domain" }).click();
    await expect(table.getByRole("row")).toHaveCount(4);
    expect(await sortPositions()).toEqual(individual);
    await expect(times.nth(1)).toHaveText("00:00:00");
    await expect(times.last().locator(".date")).toHaveText("12/23/2026");
    await table.getByRole("button", { name: "Requests", exact: true }).click();
    await expect(date).toHaveText("12/24/2026");
    await expect(times.first()).toHaveText("00:00:00");
    await expect(times.nth(1)).toHaveText("00:00:01");
  });

  test("sorts and groups the complete filtered history", async ({ page }) => {
    await setup(page, {
      initial: [
        entry("alpha.org"),
        entry("alpha.org"),
        entry("beta.org"),
        entry("gamma.org", [], { client: "192.168.1.20:54321" }),
      ],
    });
    const table = page.getByRole("table", { name: "DNS query results" });
    await expect(table.getByRole("columnheader")).toHaveText([
      /^\d{2}\/\d{2}\/\d{4}\s*$/,
      "Client",
      "Domain",
      "Group",
    ]);
    await table.getByRole("button", { name: "Time", exact: true }).click();
    await expect(rows(page).first().locator(".name")).toHaveText("alpha.org");
    await table.getByRole("button", { name: "Domain", exact: true }).click();
    await table.getByRole("button", { name: "Domain", exact: true }).click();
    await expect(rows(page).first().locator(".name")).toHaveText("gamma.org");
    await page.getByRole("button", { name: "Device" }).click();
    await page.getByRole("option", { name: "192.168.1.10" }).click();
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole("button", { name: "Group by domain" }).click();
    await expect(table.getByRole("columnheader")).toHaveText([
      /^\d{2}\/\d{2}\/\d{4}\s*$/,
      "Clients",
      "Domain",
      "Requests",
    ]);
    await table.getByRole("button", { name: "Requests", exact: true }).click();
    await expect(table.locator("tbody tr")).toHaveCount(2);
    await expect(table.locator("tbody tr").first().getByRole("cell")).toHaveText([
      /\d{2}:\d{2}:\d{2}/,
      "192.168.1.10",
      "alpha.org",
      "2",
    ]);
  });

  for (const width of [1280, 390]) {
    test(`holds arrivals during virtual scrolling and restores expanded rows (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const server = await setup(page, {
        initial: Array.from({ length: 150 }, (_, i) => entry(`host${i}.example`)),
      });
      const first = page.getByRole("button", { name: "host149.example", exact: true });
      await first.click();
      await expect(page.locator(".details")).toHaveAttribute("aria-rowindex", "3");
      await expect(page.locator(".dns-table")).toHaveAttribute("aria-rowcount", "152");
      await page.getByRole("searchbox").focus();
      await expect(page.locator(".journal-page .pagination")).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const last = page.getByRole("button", { name: "host0.example", exact: true });
      await expect(last).toBeInViewport();
      await expect(first).toHaveCount(0);
      expect(await rows(page).count()).toBeLessThan(75);
      const before = await last.boundingBox();
      const headerBefore = await page.locator(".journal-page thead").boundingBox();
      expect(before).not.toBeNull();
      expect(headerBefore).not.toBeNull();
      server.push(entry("new.example"));
      const pending = page.getByRole("button", { name: "Show new: 1", exact: true });
      await expect(pending).toBeInViewport();
      await expect(last).toBeInViewport();
      const after = await last.boundingBox();
      expect(after).not.toBeNull();
      expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
      const headerAfter = await expectNoticeInHeader(page, pending);
      expect(Math.abs(headerAfter.height - headerBefore!.height)).toBeLessThanOrEqual(1);
      await pending.click();
      await expect(rows(page).first().locator(".name")).toHaveText("new.example");
      await expect(pending).toBeHidden();
      await expect(first).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(".details")).toBeInViewport();
      await expect(page.locator(".details")).toHaveAttribute("aria-rowindex", "4");
    });
  }

  for (const width of [320, 390]) {
    test(`mobile grouped queries keep sorting reachable as the pending count grows (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const server = await setup(page, {
        initial: Array.from({ length: 150 }, (_, i) => entry(`host${i}.example`)),
      });
      await page.getByRole("button", { name: "Group by domain", exact: true }).click();
      const table = page.locator(".journal-page .dns-table.grouped");
      await expect(table).toHaveAttribute("aria-rowcount", "151");
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const last = table.getByText("host0.example", { exact: true });
      await expect(last).toBeInViewport();
      const before = await last.boundingBox();
      const headerBefore = await table.locator("thead").boundingBox();
      expect(before).not.toBeNull();
      expect(headerBefore).not.toBeNull();

      server.push(entry("new0.example"));
      const one = page.getByRole("button", { name: "Show new: 1", exact: true });
      await expect(one).toBeInViewport();
      const headerOne = await expectNoticeInHeader(page, one);
      expect(Math.abs(headerOne.height - headerBefore!.height)).toBeLessThanOrEqual(1);

      server.push(...Array.from({ length: 9 }, (_, i) => entry(`new${i + 1}.example`)));
      const ten = page.getByRole("button", { name: "Show new: 10", exact: true });
      await expect(ten).toBeInViewport();
      const headerTen = await expectNoticeInHeader(page, ten);
      expect(Math.abs(headerTen.height - headerBefore!.height)).toBeLessThanOrEqual(1);
      const after = await last.boundingBox();
      expect(after).not.toBeNull();
      expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );

      const domain = table.getByRole("button", { name: "Domain", exact: true });
      await expect(domain).toBeInViewport();
      const domainBox = await domain.boundingBox();
      const pendingBox = await ten.boundingBox();
      expect(domainBox).not.toBeNull();
      expect(pendingBox).not.toBeNull();
      expect(
        domainBox!.x + domainBox!.width <= pendingBox!.x + 1 ||
          pendingBox!.x + pendingBox!.width <= domainBox!.x + 1 ||
          domainBox!.y + domainBox!.height <= pendingBox!.y + 1 ||
          pendingBox!.y + pendingBox!.height <= domainBox!.y + 1,
        "the new-query notice must not overlap Domain sorting",
      ).toBe(true);
      if (width === 390) {
        const requestsBox = await table
          .getByRole("button", { name: "Requests", exact: true })
          .boundingBox();
        expect(requestsBox).not.toBeNull();
        expect(Math.abs(requestsBox!.y - domainBox!.y)).toBeLessThanOrEqual(1);
      }
      await domain.click();
      await expect(table.locator(".domain-sort-header")).toHaveAttribute("aria-sort", "ascending");
      const requests = table.getByRole("button", { name: "Requests", exact: true });
      await expect(requests).toBeInViewport();
      await requests.click();
      await expect(table.locator(".count-sort-header")).toHaveAttribute("aria-sort", "descending");
    });
  }

  test("works on a phone screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page, {
      initial: [
        entry("a-very-long-subdomain-name.of.some.service.example.org"),
        entry("notagoogle.com", [groupMatch(1, "notagoogle.com")]),
      ],
    });
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("searchbox").fill("google");
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Domain", exact: true }).click();
    await page.getByRole("button", { name: "notagoogle.com", exact: true }).click();
    await expect(page.locator(".details")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  });
});
