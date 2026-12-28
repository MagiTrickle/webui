import { expect, type Page, test } from "@playwright/test";

type Kind = "groups" | "subscriptions";

function rule(index: number, pattern: string, type = "domain") {
  return { id: (0x20000000 + index).toString(16), rule: pattern, type, enable: true };
}

async function openPanel(
  page: Page,
  kind: Kind,
  rules: ReturnType<typeof rule>[],
  locale = "en",
  second?: ReturnType<typeof rule>[],
) {
  const groups = kind === "groups";
  const item = {
    id: "10000000",
    name: "Media",
    color: "#6655aa",
    interface: "eth0",
    enable: true,
    priority: 300,
    ...(!groups && { url: "https://example.org/list", interval: 86400, lastUpdate: 1797600000 }),
    rules,
  };
  const fixtures: Record<string, unknown> = {
    "/auth": { enabled: false },
    "/groups": {
      groups: !groups
        ? []
        : second
          ? [item, { ...item, name: "Work", id: "10100000", rules: second }]
          : [item],
    },
    "/subscriptions": { subscriptions: groups ? [] : [item] },
    "/profiles": { profiles: [] },
    "/system/interfaces": { interfaces: [{ id: "eth0", name: "WAN" }] },
    "/system/update": { installed_version: "test", can_install: false },
    "/system/update/status": { stage: "idle" },
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    return route.fulfill({ json: fixtures[path] ?? {} });
  });
  await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));
  await page.addInitScript(
    (lang) => localStorage.setItem("locale", JSON.stringify({ value: lang })),
    locale,
  );
  await page.goto("/");
  if (!groups) await page.getByRole("tab", { name: /Subscriptions|Подписки/ }).click();
  const panel = page.locator(groups ? ".group" : ".subscription-panel").first();
  await expect(panel).toBeVisible({ timeout: 30000 });
  return panel;
}

test("errors take precedence over duplicates and track fixes and deletions", async ({ page }) => {
  const panel = await openPanel(page, "groups", [
    rule(1, "one.example.org"),
    rule(2, "bad..example.org"),
    rule(3, "one.example.org"),
    rule(4, "bad-subnet", "subnet"),
  ]);
  const trigger = panel.locator(".group-invalid-indicator");
  const duplicate = panel.locator(".group-duplicate-indicator");
  const items = page.getByRole("menuitem");
  await expect(duplicate).toHaveCount(0);
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText(/domain.*bad\.\.example\.org.*#2/);
  await expect(items.last()).toContainText(/subnet.*bad-subnet.*#4/);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await items.first().click();
  await expect(items).toHaveCount(0);
  const input = panel.locator('.rule[data-index="1"] .pattern-input');
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(panel.locator('.rule[data-index="1"] .rule-row')).toHaveCSS(
    "animation-name",
    "invalid-rule-focus",
  );
  await input.fill("fixed.example.org");
  await trigger.click();
  await expect(items).toHaveCount(1);
  await items.click();
  const last = panel.locator('.rule[data-index="3"]');
  await expect(last.locator(".pattern-input")).toBeFocused();
  await last.locator(".actions button").last().click();
  await expect(trigger).toHaveCount(0);
  await duplicate.click();
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("one.example.org");
});

test("subscription URL and rule errors can be selected and fixed independently", async ({
  page,
}) => {
  const panel = await openPanel(page, "subscriptions", [rule(1, "invalid-subnet", "subnet")]);
  await page.setViewportSize({ width: 390, height: 844 });
  const url = panel.locator(".subscription-url-input");
  const trigger = panel.locator(".subscription-invalid-indicator");
  await url.fill("bad url");
  await trigger.click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("URL");
  await items.first().click();
  await expect(url).toBeFocused();
  await expect(items).toHaveCount(0);
  await url.fill("https://example.org/valid.txt");
  await trigger.click();
  await expect(items).toHaveCount(1);
  await items.click();
  const type = panel.locator(".subscription-rule-type [data-select-trigger]");
  await expect(type).toBeFocused();
  await type.click();
  await page.getByRole("option", { name: "Regex", exact: true }).click();
  await expect(trigger).toHaveCount(0);
  // The warning must not push the update controls onto a new line.
  const height = () =>
    panel.locator(".subscription-header").evaluate((el) => el.getBoundingClientRect().height);
  for (const width of [390, 540, 700, 701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    const initial = await height();
    await url.fill("bad url");
    await expect(trigger).toBeVisible();
    expect(await height()).toBe(initial);
    await url.fill("https://example.org/valid.txt");
    await expect(trigger).toHaveCount(0);
    expect(await height()).toBe(initial);
  }
  await url.fill("");
  await trigger.click();
  await expect(items).toHaveCount(1);
  await items.click();
  await expect(url).toBeFocused();
});

for (const kind of ["groups", "subscriptions"] as const) {
  const groups = kind === "groups";
  test(`${kind} navigate to error #100000 in a collapsed list and through a search filter`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const rules = Array.from({ length: 100000 }, (_, i) => rule(i, `item${i}.example.org`));
    rules[0].rule = "needle.example.org";
    rules[99999] = rule(99999, "last-invalid", "subnet");
    const panel = await openPanel(page, kind, rules);
    const trigger = panel.locator(
      groups ? ".group-invalid-indicator" : ".subscription-invalid-indicator",
    );
    const toggle = panel.locator("[data-collapsible-trigger]");
    const rows = panel.locator(groups ? ".rule" : ".subscription-rule");
    const target = panel.locator(
      groups ? '.rule[data-index="99999"]' : '.subscription-rule[data-index="99999"]',
    );
    const field = target.locator(groups ? ".pattern-input" : ".type [data-select-trigger]");
    async function jump() {
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await trigger.click();
      const item = page.getByRole("menuitem");
      await expect(item).toContainText(/subnet.*last-invalid.*#100000/);
      await item.click();
      await expect(item).toHaveCount(0);
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(field).toBeFocused({ timeout: 15000 });
      await expect(field).toBeInViewport();
      await expect.poll(() => rows.count()).toBeLessThan(250);
    }
    await jump();
    await page.evaluate(() => scrollTo(0, 0));
    await toggle.click();
    const search = page.locator(".search-input:visible").first();
    await search.fill("needle");
    await toggle.click();
    await expect(panel.locator(".rules-header-column.total")).toHaveText("#1", { timeout: 20000 });
    await expect(rows).toHaveCount(1);
    await toggle.click();
    await page.setViewportSize({ width: 390, height: 844 });
    await jump();
    await expect(search).toHaveValue("needle");
    await expect(rows).toHaveCount(2);
    await expect(target.locator(".rule-number")).toHaveText("100000");
  });
}

for (const locale of ["en", "ru"]) {
  for (const kind of ["groups", "subscriptions"] as const) {
    test(`${kind} keep columns and rows 7–8 stable across the mobile breakpoint (${locale})`, async ({
      page,
    }) => {
      test.setTimeout(60000);
      const rules = Array.from({ length: 8 }, (_, i) => rule(i, `site${i}.example.org`));
      rules[2].rule = rules[0].rule;
      rules[5].rule = "very-long-subdomain.".repeat(10) + "example.org";
      rules[6] = rule(6, "300.0.0.1/24", "subnet");
      const panel = await openPanel(page, kind, rules, locale);
      await panel.locator("[data-collapsible-trigger]").click();
      const rows = panel.locator(".rules-row");
      await expect(rows).toHaveCount(8);
      await page.evaluate(() => document.fonts.ready);
      const editable = kind === "groups";
      if (editable) await expect(rows.first().locator(".duplicate-indicator")).toBeVisible();
      const invalid = rows.nth(6);
      const pattern = invalid.locator(".pattern-input");
      for (const width of [390, 540, 700, 701, 1280, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const header = panel.locator(".rules-header");
        await expect(header).toBeVisible({ visible: width > 700 });
        await expect(invalid.locator(".rule-invalid-indicator")).toBeVisible();
        const measure = () =>
          panel.evaluate((root) => {
            const box = (el: Element) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              return [x, y + scrollY, width, height];
            };
            const columns = (el: Element) =>
              [...el.children].map((cell) => {
                const [x, , width] = box(cell);
                return [x, width];
              });
            return {
              overflow: document.documentElement.scrollWidth - innerWidth,
              columns: columns(root.querySelector(".rules-header")!),
              rows: [...root.querySelectorAll(".rules-row")].map((row) => ({
                columns: columns(row),
                box: box(row),
                pattern: box(row.querySelector(".pattern-field")!),
                type: box(row.querySelector(".type")!),
                slot: box(row.querySelector(".alert-indicator-slot")!),
                toggle: box(row.querySelector('[role="switch"]')!),
              })),
            };
          });
        const before = await measure();
        expect(before.overflow).toBe(0);
        for (const row of before.rows) {
          if (width > 700) {
            expect(row.columns).toEqual(before.columns);
            expect(row.slot[0] + row.slot[2]).toBeLessThan(row.type[0]);
            expect(row.type[0] + row.type[2]).toBeLessThan(row.toggle[0]);
          } else {
            expect(row.pattern[1]).toBeLessThan(row.type[1]);
            expect(row.slot[0] + row.slot[2]).toBeLessThan(row.toggle[0]);
          }
          expect(row.slot[0]).toEqual(before.rows[0].slot[0]);
          expect(row.toggle[0]).toEqual(before.rows[0].toggle[0]);
        }
        if (editable) {
          await pattern.fill("192.0.2.0/24");
          await expect(panel.locator(".group-duplicate-indicator")).toBeVisible();
          expect(await measure()).toEqual(before);
          await pattern.fill("300.0.0.1/24");
          await expect(panel.locator(".group-invalid-indicator")).toBeVisible();
          expect(await measure()).toEqual(before);
        }
      }
    });
  }
}

test("a long invalid menu scrolls independently and can reveal its last item twice", async ({
  page,
}) => {
  const rules = Array.from({ length: 1000 }, (_, i) => rule(i, `bad..${i}.example`));
  const panel = await openPanel(page, "groups", rules);
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = panel.locator(".group-invalid-indicator");
  const target = panel.locator('.rule[data-index="999"] .pattern-input');
  const menu = page.locator(".rule-menu");
  for (let i = 0; i < 2; i++) {
    await trigger.click();
    await expect(menu).toBeVisible();
    const top = await page.evaluate(() => scrollY);
    await expect.poll(() => menu.getByRole("menuitem").count()).toBeLessThan(100);
    const last = menu.getByRole("menuitem").filter({ hasText: "#1000" });
    await expect(async () => {
      await menu.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await expect(last).toBeInViewport({ timeout: 500 });
    }).toPass({ timeout: 8000 });
    expect(await page.evaluate(() => scrollY)).toBe(top);
    await last.click();
    await expect(menu).toHaveCount(0);
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
    await expect(target).toHaveAttribute("data-save-error", "");
    await page.evaluate(() => scrollTo(0, 0));
  }
});

test("search highlights a matching heading or filtered rows, including after a reveal", async ({
  page,
}) => {
  const panel = await openPanel(page, "groups", [
    rule(1, "media.example.org"),
    rule(2, "bad..test"),
  ]);
  const search = page.locator(".search-input:visible").first();
  await panel.locator("[data-collapsible-trigger]").click();
  await search.fill("media");
  await expect(panel.locator(".group-name-field mark")).toHaveText("Media");
  await expect(panel.locator(".rule")).toHaveCount(2);
  await expect(panel.locator(".rule mark")).toHaveCount(0);

  await search.fill("EXAMPLE");
  await expect(panel.locator(".rule")).toHaveCount(1);
  await expect(panel.locator(".pattern mark")).toHaveText("example");
  await panel.locator(".group-invalid-indicator").click();
  await page.getByRole("menuitem").click();
  const pinned = panel.locator('.rule[data-index="1"]');
  await expect(pinned.locator(".pattern-input")).toBeFocused();
  await expect(panel.locator(".rule")).toHaveCount(2);
  await expect(pinned.locator("mark")).toHaveCount(0);
  await expect(panel.locator(".pattern mark")).toHaveText("example");
});

test("deleting an expanded search result keeps the next group's own rule indices", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const first = await openPanel(
    page,
    "groups",
    [rule(1, "xxx.filtered"), rule(2, "valid.filtered"), rule(3, "bad..filtered")],
    "en",
    [rule(4, "last.filtered")],
  );
  const second = page.locator('.group[data-uuid="10100000"]');
  await first.locator("[data-collapsible-trigger]").click();
  await second.locator("[data-collapsible-trigger]").click();
  const search = page.locator(".search-input:visible").first();
  await search.fill("filtered");
  await expect(first.locator("mark")).toHaveCount(3);
  page.once("dialog", (dialog) => dialog.accept());
  await first.locator('[data-value="Delete Group"] button').click();
  await expect(page.locator(".group:visible")).toHaveCount(1);
  await expect(second.locator(".pattern-input")).toHaveValue("last.filtered");
  await expect(second.locator(".rule-number")).toHaveText("1");
  await expect(second.locator("mark")).toHaveText("filtered");
  await expect(search).toHaveValue("filtered");
  expect(errors).toEqual([]);
});

test("a rule revealed through a filter follows a cross-group drag", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const first = await openPanel(
    page,
    "groups",
    [rule(1, "one.filtered"), rule(2, "bad..example"), rule(3, "two.filtered")],
    "en",
    [rule(4, "last.filtered")],
  );
  const second = page.locator('.group[data-uuid="10100000"]');
  const search = page.locator(".search-input:visible").first();
  await search.fill("filtered");
  await second.locator("[data-collapsible-trigger]").click();
  await expect(second.locator("mark")).toHaveCount(1);
  await first.locator(".group-invalid-indicator").click();
  await page.getByRole("menuitem").filter({ hasText: "#2" }).click();
  const moved = '.rule[data-uuid="20000002"]';
  await expect(first.locator(moved + " .pattern-input")).toBeFocused();
  await first.locator(moved + " .grip").dragTo(second.locator(".group-header"));
  await expect(second.locator(".rule")).toHaveCount(2);
  await expect(second.locator(moved + " .rule-number")).toHaveText("1");
  await expect(second.locator(".group-invalid-indicator")).toBeVisible();
  await expect(first.locator(".group-invalid-indicator")).toHaveCount(0);
  await expect(first.locator(".rule")).toHaveCount(2);
  await expect(search).toHaveValue("filtered");
  expect(errors).toEqual([]);
});
