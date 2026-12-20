import { expect, test } from "@playwright/test";

for (const auth of [false, true]) {
  test(`navigation yields to version and controls before they wrap, logout=${auth}`, async ({
    page,
  }) => {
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
    await expect(nav.locator(".version-text")).toBeVisible();
    await expect(nav.locator(".logout button")).toHaveCount(auth ? 1 : 0);
    await expect(nav.locator(".version-text")).toHaveText(build.split(" (")[0]);
    await nav.locator(".info button").click();
    await expect(page.getByRole("dialog").locator(".build")).toHaveText(`Build: ${build}`);
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.fonts.ready);

    for (const lang of ["en", "ru"]) {
      await resize(1280);
      await expect(tabs).toBeVisible();
      if (lang === "ru") await nav.locator(".locale button").click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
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
      await tabs.getByRole("tab").first().click();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      await menu.click();
      await resize(1280);
      await expect(menu).toBeHidden();
      await expect(tabs).toBeVisible();
    }
  });
}
