import { expect, type Page, test } from "@playwright/test";

async function mockHeader(page: Page, auth = false) {
  const responses: Record<string, unknown> = {
    "/auth": { enabled: auth },
    "/groups": { groups: [] },
    "/subscriptions": { subscriptions: [] },
    "/profiles": { profiles: [] },
    "/system/interfaces": { interfaces: [] },
    "/system/update": { installed_version: "test", can_install: false },
    "/system/update/status": { stage: "idle" },
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    return route.fulfill({ json: responses[path] ?? {} });
  });
  await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));
}

test("arrow keys stay on the current navigation level when an editor changes", async ({ page }) => {
  await mockHeader(page);
  await page.goto("/");
  const nav = page.getByRole("navigation");
  const routing = nav.getByRole("tab", { name: "Routing", exact: true });
  const settings = nav.getByRole("tab", { name: "Settings", exact: true });
  const sections = page.getByRole("tablist", { name: "Routing" });
  const groups = sections.getByRole("tab", { name: "Groups" });
  const subscriptions = sections.getByRole("tab", { name: "Subscriptions" });

  await routing.press("ArrowLeft");
  await expect(settings).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(routing).toBeFocused();
  await page.keyboard.press("End");
  await expect(settings).toBeFocused();
  await page.keyboard.press("Home");
  await expect(routing).toBeFocused();

  await groups.press("ArrowRight");
  await expect(subscriptions).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Subscriptions", exact: true })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(groups).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Groups", exact: true })).toBeVisible();
});

test("the compact menu closes on keyboard selection and returns focus to its button", async ({
  page,
}) => {
  await mockHeader(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const nav = page.getByRole("navigation");
  const menu = nav.getByRole("button", { name: "Open menu" });
  for (const [key, section] of [
    ["Enter", "Settings"],
    ["Space", "Routing"],
  ]) {
    await menu.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press(section === "Settings" ? "End" : "Home");
    await expect(nav.getByRole("tab", { name: section, exact: true })).toBeFocused();
    await page.keyboard.press(key);
    await expect(menu).toBeFocused();
    await expect(page.getByRole("tablist", { name: section, exact: true })).toBeVisible();
  }
});

for (const legacy of ["Groups", "Subscriptions"]) {
  test(`Routing restores the former ${legacy} tab and remembers later navigation`, async ({
    page,
  }) => {
    await mockHeader(page);
    const other = legacy === "Groups" ? "Subscriptions" : "Groups";
    await page.addInitScript(
      ({ legacy, other }) => {
        if (localStorage.getItem("active_tab")) return;
        localStorage.setItem("active_tab", JSON.stringify({ value: legacy.toLowerCase() }));
        // An explicit top-level choice takes precedence over a stale nested tab.
        localStorage.setItem("routing_tab", JSON.stringify({ value: other.toLowerCase() }));
      },
      { legacy, other },
    );
    await page.goto("/");
    const nav = page.getByRole("navigation");
    const routing = nav.getByRole("tab", { name: "Routing", exact: true });
    const settings = nav.getByRole("tab", { name: "Settings", exact: true });
    const sections = page.getByRole("tablist", { name: "Routing", exact: true });
    const selected = sections.getByRole("tab", { selected: true });
    await expect(routing).toHaveAttribute("aria-selected", "true");
    await expect(selected).toHaveText(legacy);
    await settings.click();
    await page.reload();
    await expect(settings).toHaveAttribute("aria-selected", "true");
    await routing.click();
    await expect(selected).toHaveText(legacy);
    await sections.getByRole("tab", { name: other, exact: true }).click();
    await expect(selected).toHaveText(other);
    await page.reload();
    await expect(routing).toHaveAttribute("aria-selected", "true");
    await expect(selected).toHaveText(other);
  });
}

for (const auth of [false, true]) {
  test(`navigation yields to version and controls before they wrap, logout=${auth}`, async ({
    page,
  }) => {
    await mockHeader(page, auth);
    const build = auth ? "0.9.4 (abcdef1)" : (process.env.PW_PACKAGE_VERSION ?? "0.0.0");
    if (auth) {
      await page.route("/", async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
          /<meta name="package-version"[^>]*>/,
          `<meta name="package-version" content="${build}" data-dev="true">`,
        );
        await route.fulfill({ response, body });
      });
      await page.addInitScript(() =>
        localStorage.setItem("auth", JSON.stringify({ value: "token" })),
      );
    }
    await page.goto("/");
    const nav = page.locator("main nav");
    const menu = nav.locator(".mobile-dropdown-btn");
    const tabs = nav.getByRole("tablist");
    const resize = (width: number) => page.setViewportSize({ width, height: 900 });
    const version = nav.getByRole("button", { name: /Software update:/ });
    await expect(version.locator(".version-text")).toBeVisible();
    await expect(version).toHaveText(build.split(" (")[0]);
    if (auth) await expect(version.locator(".version-dot")).toBeVisible();
    await expect(nav.locator(".logout button")).toHaveCount(auth ? 1 : 0);
    await nav.locator(".info button").click();
    await expect(page.getByRole("dialog").locator(".build")).toHaveText(`Build: ${build}`);
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.fonts.ready);

    for (const lang of ["en", "ru"]) {
      await resize(1280);
      await expect(tabs).toBeVisible();
      if (lang === "ru") await nav.locator(".locale button").click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      const routing = lang === "en" ? "Routing" : "Маршрутизация";
      const sections = page.getByRole("tablist", { name: routing, exact: true });
      await expect(tabs.getByRole("tab", { selected: true })).toHaveText(routing);
      await expect(sections.getByRole("tab")).toHaveText(
        lang === "en" ? ["Groups", "Subscriptions"] : ["Группы", "Подписки"],
      );
      const search = page.locator("[data-page-search]:visible").first();
      const label = lang === "en" ? "Search groups and rules..." : "Поиск по группам и правилам...";
      await expect(search).toHaveAccessibleName(label);
      await expect(search).toHaveAttribute("placeholder", label);
      const { boundary, height } = await nav.evaluate((el) => {
        const width = (selector: string) =>
          el.querySelector(selector)!.getBoundingClientRect().width;
        const main = el.closest("main")!;
        const margins =
          innerWidth - main.clientWidth + 2 * parseFloat(getComputedStyle(main).paddingLeft);
        const boundary = Math.ceil(
          width("[data-tabs-list]") +
            width(".header-settings") +
            parseFloat(getComputedStyle(el).columnGap) +
            margins,
        );
        return { boundary, height: el.getBoundingClientRect().height };
      });
      for (const width of [1920, 1280, boundary + 1, boundary, boundary - 1, 701, 700, 540, 390]) {
        await resize(width);
        const compact = width <= 700 || width < boundary;
        await expect(compact ? menu : tabs).toBeVisible();
        await expect(compact ? tabs : menu).toBeHidden();
        const state = await nav.evaluate((el) => {
          const version = el.querySelector(".version-text")!;
          const controls = el.querySelector(".header-settings")!.getBoundingClientRect();
          const row = el.getBoundingClientRect();
          return {
            height: row.height,
            centered: Math.abs(controls.top + controls.height / 2 - row.top - row.height / 2) < 1,
            clipped: version.scrollWidth > version.clientWidth,
            overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        if (width > 700) expect(state.height).toBe(height);
        expect(state, `${lang} at ${width}px`).toMatchObject({
          centered: true,
          clipped: false,
          overflow: false,
        });
      }
      await menu.click();
      await expect(tabs).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await expect(tabs).toBeHidden();
      await menu.click();
      await tabs.getByRole("tab", { name: routing, exact: true }).click();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      await expect(sections).toBeVisible();
      await menu.click();
      await resize(1280);
      await expect(menu).toBeHidden();
      await expect(tabs).toBeVisible();
    }
  });
}

test("first visit follows system locale (ru or fallback to en) until overridden", async ({
  browser,
  baseURL,
}) => {
  const ruContext = await browser.newContext({ baseURL, locale: "ru-RU" });
  try {
    const page = await ruContext.newPage();
    await mockHeader(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    await expect(
      page.getByRole("navigation").getByRole("tab", { name: "Маршрутизация", exact: true }),
    ).toBeVisible();

    await page.locator(".locale button").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("navigation").getByRole("tab", { name: "Routing", exact: true }),
    ).toBeVisible();
  } finally {
    await ruContext.close();
  }

  const deContext = await browser.newContext({ baseURL, locale: "de-DE" });
  try {
    const page = await deContext.newPage();
    await mockHeader(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("navigation").getByRole("tab", { name: "Routing", exact: true }),
    ).toBeVisible();
  } finally {
    await deContext.close();
  }
});
