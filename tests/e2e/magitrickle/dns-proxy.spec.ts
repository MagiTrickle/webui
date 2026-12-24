import { expect, test, type Page } from "@playwright/test";

import type {
  DnsProxySettings,
  DnsProxySnapshot,
} from "../../../src/magitrickle/modules/dns/config";

const keenetic = process.env.VITE_ENTWARE_KN === "1";
const tags = { tag: "@entware_kn" };

async function backend(page: Page) {
  const state = {
    settings: { interceptAll: false, interceptExclude: [] } as DnsProxySettings,
    mode: "auto" as "auto" | "proxy" | "nfqueue",
    disableRemap53: false,
    version: 1,
    writes: [] as { settings: DnsProxySettings; revision: string }[],
    failure: "" as "" | "disk" | "apply" | "malformed" | "mismatch" | "disk-mismatch" | "old",
  };
  const snapshot = (): DnsProxySnapshot => ({
    settings: structuredClone(state.settings),
    revision: String(state.version),
    context: {
      mode: state.mode,
      disableRemap53: state.disableRemap53,
      link: ["br0"],
      host: { address: "::", port: 3553 },
      upstream: { address: "127.0.0.1", port: 53 },
    },
    runtime: {
      mode:
        state.mode === "proxy" || (state.mode === "auto" && state.settings.interceptAll)
          ? "proxy"
          : "nfqueue",
    },
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (path === "/auth") return route.fulfill({ json: { enabled: false } });
    if (path === "/system/dns/proxy") {
      if (state.failure === "old")
        return route.fulfill({ status: 404, json: { error: "Not found" } });
      if (request.method() === "PUT") {
        const value = request.postDataJSON();
        state.writes.push(value);
        if (value.revision !== String(state.version))
          return route.fulfill({
            status: 409,
            json: { ...snapshot(), code: "REVISION_CONFLICT", error: "Settings changed" },
          });
        if (state.failure === "apply")
          return route.fulfill({
            status: 500,
            json: {
              ...snapshot(),
              code: "APPLY_FAILED",
              applied: false,
              error: "Could not start DNS proxy",
            },
          });
        if (state.failure === "malformed")
          return route.fulfill({ json: { settings: value.settings } });
        if (state.failure === "mismatch") return route.fulfill({ json: snapshot() });
        if (state.failure === "disk-mismatch")
          return route.fulfill({
            status: 500,
            json: { ...snapshot(), code: "PERSISTENCE_FAILED", applied: true, error: "Disk full" },
          });
        state.settings = value.settings;
        state.version++;
        if (state.failure === "disk")
          return route.fulfill({
            status: 500,
            json: { ...snapshot(), code: "PERSISTENCE_FAILED", applied: true, error: "Disk full" },
          });
      }
      return route.fulfill({ json: snapshot() });
    }
    if (path === "/groups") return route.fulfill({ json: { groups: [] } });
    if (path === "/subscriptions") return route.fulfill({ json: { subscriptions: [] } });
    if (path === "/system/interfaces")
      return route.fulfill({ json: { interfaces: [{ id: "br0" }] } });
    if (path === "/keenetic/policy")
      return route.fulfill({
        json: {
          settings: { enabled: false, policy_id: "", mode: "include" },
          runtime: { state: "disabled" },
        },
      });
    if (path === "/keenetic/policies") return route.fulfill({ json: { policies: [] } });
    if (path === "/system/update")
      return route.fulfill({
        json: {
          installed_version: "0.9.3",
          installed_revision: 1,
          asset_suffix: "",
          can_install: false,
          reason: "",
        },
      });
    if (path === "/system/update/status") return route.fulfill({ json: { stage: "idle" } });
    return route.fulfill({ json: {} });
  });
  await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));
  return state;
}

async function open(page: Page, russian = false) {
  await expect(page.locator("nav")).toBeVisible();
  const menu = page.getByRole("button", {
    name: russian ? "Открыть меню" : "Open menu",
    exact: true,
  });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("tab", { name: russian ? "Настройки" : "Settings", exact: true }).click();
  if (keenetic)
    await page
      .getByRole("tab", { name: russian ? "Перехват DNS" : "DNS interception", exact: true })
      .click();
}

function scenarios() {
  test("external DNS interception saves typed settings and preserves a draft across tabs", async ({
    page,
  }) => {
    const state = await backend(page);
    await page.goto("/");
    await open(page);
    const toggle = page.getByRole("switch", {
      name: "Intercept DNS queries to external servers",
      exact: true,
    });
    await toggle.click();
    const sources = page.getByRole("textbox", { name: "Excluded DNS sources", exact: true });
    await sources.fill("dns.local");
    await expect(sources).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#save-dns-proxy")).toBeDisabled();
    await sources.fill("192.168.1.2, fd00::2\n10.0.0.0/8");
    await page.getByRole("tab", { name: "Groups", exact: true }).click();
    await open(page);
    await expect(sources).toHaveValue("192.168.1.2, fd00::2\n10.0.0.0/8");
    await page.locator("#save-dns-proxy").click();
    await expect(page.locator("#save-dns-proxy")).toBeDisabled();
    expect(state.writes).toEqual([
      {
        settings: {
          interceptAll: true,
          interceptExclude: ["10.0.0.0/8", "192.168.1.2", "fd00::2"],
        },
        revision: "1",
      },
    ]);
    await expect(page.locator(".context")).toContainText("DNS proxy");
    await page.reload();
    await open(page);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(sources).toHaveValue("10.0.0.0/8\n192.168.1.2\nfd00::2");
  });

  test("apply failures and malformed replies keep the draft; applied disk errors allow retry", async ({
    page,
  }) => {
    const state = await backend(page);
    await page.goto("/");
    await open(page);
    const toggle = page.getByRole("switch", {
      name: "Intercept DNS queries to external servers",
      exact: true,
    });
    await toggle.click();
    const save = page.locator("#save-dns-proxy");
    state.failure = "apply";
    await save.click();
    await expect(page.locator(".dns-card .error")).toHaveText("Could not start DNS proxy");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(state.settings.interceptAll).toBe(false);
    state.failure = "malformed";
    await save.click();
    await expect(page.locator(".dns-card .error")).toHaveText(
      "Invalid DNS interception settings response.",
    );
    await expect(save).toBeEnabled();
    state.failure = "disk";
    await save.click();
    await expect(page.locator(".dns-card .notice")).toContainText(
      "Changes are applied but not saved to disk.",
    );
    await expect(save).toBeEnabled();
    expect(state.settings.interceptAll).toBe(true);
    state.failure = "";
    await save.click();
    await expect(save).toBeDisabled();
    await expect(page.locator(".dns-card .notice")).toHaveCount(0);
    expect(state.writes.at(-1)?.revision).toBe("2");
  });

  test("valid but mismatched acknowledgements preserve the submitted draft", async ({ page }) => {
    const state = await backend(page);
    await page.goto("/");
    await open(page);
    const toggle = page.getByRole("switch", {
      name: "Intercept DNS queries to external servers",
      exact: true,
    });
    await toggle.click();
    const sources = page.getByRole("textbox", { name: "Excluded DNS sources", exact: true });
    await sources.fill("192.168.1.2");
    for (const failure of ["mismatch", "disk-mismatch"] as const) {
      state.failure = failure;
      await page.locator("#save-dns-proxy").click();
      await expect(page.locator(".dns-card .error")).toHaveText(
        "The server did not confirm the DNS settings request. Your draft is preserved.",
      );
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await expect(sources).toHaveValue("192.168.1.2");
      await expect(page.locator("#save-dns-proxy")).toBeEnabled();
      await expect(page.locator(".dns-card .notice")).toHaveCount(0);
      expect(state.settings).toEqual({ interceptAll: false, interceptExclude: [] });
    }
  });

  test("revision conflict cannot silently replace a newer router setting", async ({ page }) => {
    const state = await backend(page);
    await page.goto("/");
    await open(page);
    const toggle = page.getByRole("switch", {
      name: "Intercept DNS queries to external servers",
      exact: true,
    });
    await toggle.click();
    state.version++;
    await page.locator("#save-dns-proxy").click();
    await expect(page.locator(".dns-card .error")).toContainText(
      "DNS settings changed on the router.",
    );
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(state.settings.interceptAll).toBe(false);
    await page.getByRole("button", { name: "Reload saved settings", exact: true }).click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.locator("#save-dns-proxy")).toBeDisabled();
  });

  test("unsupported backend does not expose writable interception controls", async ({ page }) => {
    const state = await backend(page);
    state.failure = "old";
    await page.goto("/");
    await open(page);
    await expect(
      page.getByText(
        "This backend does not support DNS interception settings in the web interface.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("switch", { name: "Intercept DNS queries to external servers", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("#save-dns-proxy")).toBeDisabled();
    expect(state.writes).toHaveLength(0);
  });

  test("explicit NFQUEUE keeps interception settings dormant", async ({ page }) => {
    const state = await backend(page);
    state.mode = "nfqueue";
    await page.goto("/");
    await open(page);
    await expect(
      page.getByText(
        "These settings are kept for DNS proxy mode and do not change NFQUEUE observation.",
        { exact: true },
      ),
    ).toBeVisible();
    await page
      .getByRole("switch", { name: "Intercept DNS queries to external servers", exact: true })
      .click();
    await page.locator("#save-dns-proxy").click();
    await expect(page.locator("#save-dns-proxy")).toBeDisabled();
    expect(state.settings.interceptAll).toBe(true);
    expect(state.mode).toBe("nfqueue");
  });

  for (const russian of [false, true])
    for (const width of [1280, 390]) {
      test(`DNS interception remains usable at ${width}px (${russian ? "ru" : "en"})`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        if (russian)
          await page.addInitScript(() =>
            localStorage.setItem("locale", JSON.stringify({ value: "ru" })),
          );
        await backend(page);
        await page.goto("/");
        await open(page, russian);
        await page
          .getByRole("switch", {
            name: russian
              ? "Перехватывать DNS-запросы к внешним серверам"
              : "Intercept DNS queries to external servers",
            exact: true,
          })
          .click();
        const sources = page.getByRole("textbox", {
          name: russian ? "Исключённые источники DNS-запросов" : "Excluded DNS sources",
          exact: true,
        });
        await sources.fill("2001:db8:1234:5678::/64");
        await expect(sources).toBeVisible();
        await expect(page.locator("#save-dns-proxy")).toBeEnabled();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
        await page.screenshot({
          path: testInfo.outputPath("dns-interception.png"),
          fullPage: true,
        });
      });
    }
}

if (keenetic) test.describe("Keenetic DNS interception", tags, scenarios);
else test.describe("DNS interception", scenarios);
