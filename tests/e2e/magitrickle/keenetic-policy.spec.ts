import { expect, test, type Page } from "@playwright/test";

const keenetic = process.env.VITE_ENTWARE_KN === "1";

type Settings = { enabled: boolean; policy_id: string; mode: "include" | "exclude" };

async function mockBackend(page: Page, initial?: Partial<Settings>) {
  const state = {
    settings: {
      enabled: false,
      policy_id: "",
      mode: "include",
      ...initial,
    } as Settings,
    policies: [
      { id: "Policy0", name: "VPN", available: true },
      { id: "Policy1", name: "Gaming", available: true },
      { id: "Policy2", name: "Unready", available: false },
    ],
    writes: 0,
    dnsSettings: { interceptAll: false, interceptExclude: [] as string[] },
    dnsWrites: 0,
    listReads: 0,
    settingsReads: 0,
    listFailure: false,
    diskFailure: false,
  };

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/api/v1", "");
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }
    if (path === "/auth") {
      await route.fulfill({ json: { enabled: false } });
      return;
    }
    if (path === "/keenetic/policy") {
      state.settingsReads++;
      if (req.method() === "PUT") {
        state.writes++;
        const next = req.postDataJSON() as Settings;
        if (next.enabled && state.listFailure) {
          await route.fulfill({
            status: 502,
            json: { code: "KEENETIC_RCI_UNAVAILABLE", error: "RCI is unavailable" },
          });
          return;
        }
        state.settings = next;
      }
      const selected = state.policies.find((p) => p.id === state.settings.policy_id);
      const value = {
        settings: state.settings,
        runtime: !state.settings.enabled
          ? { state: "disabled" }
          : !selected
            ? { state: "unavailable", reason: "POLICY_NOT_FOUND" }
            : !selected.available
              ? { state: "unavailable", reason: "POLICY_UNAVAILABLE" }
              : { state: "ready" },
      };
      await route.fulfill({
        status: req.method() === "PUT" && state.diskFailure ? 500 : 200,
        json:
          req.method() === "PUT" && state.diskFailure
            ? { ...value, code: "PERSISTENCE_FAILED", applied: true, error: "Disk is full" }
            : value,
      });
      return;
    }
    if (path === "/keenetic/policies") {
      state.listReads++;
      await route.fulfill({
        status: state.listFailure ? 502 : 200,
        json: state.listFailure ? { error: "RCI is unavailable" } : { policies: state.policies },
      });
      return;
    }
    if (path === "/system/dns/proxy") {
      if (req.method() === "PUT") {
        state.dnsWrites++;
        state.dnsSettings = req.postDataJSON().settings;
      }
      return route.fulfill({
        json: {
          settings: state.dnsSettings,
          revision: `dns-${state.dnsWrites + 1}`,
          context: {
            mode: "auto",
            disableRemap53: false,
            link: ["br0"],
            host: { address: "::", port: 3553 },
            upstream: { address: "127.0.0.1", port: 53 },
          },
          runtime: { mode: state.dnsSettings.interceptAll ? "proxy" : "nfqueue" },
        },
      });
    }
    if (path === "/groups") {
      await route.fulfill({ json: { groups: [] } });
      return;
    }
    if (path === "/subscriptions") {
      await route.fulfill({ json: { subscriptions: [] } });
      return;
    }
    if (path === "/system/interfaces") {
      await route.fulfill({ json: { interfaces: [{ id: "blackhole" }, { id: "nwg0" }] } });
      return;
    }
    if (path === "/system/update") {
      await route.fulfill({
        json: {
          installed_version: "0.9.3",
          installed_revision: 1,
          asset_suffix: "entware_aarch64-3.10_kn.ipk",
          can_install: true,
          reason: "",
        },
      });
      return;
    }
    if (path === "/system/update/status") {
      await route.fulfill({ json: { stage: "idle" } });
      return;
    }
    await route.fulfill({ json: {} });
  });
  await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));

  return state;
}

test("generic MagiTrickle UI offers DNS settings without Keenetic policy requests", async ({
  page,
}) => {
  test.skip(keenetic, "generic build only");
  const state = await mockBackend(page);
  await page.goto("/");
  await expect(page.getByRole("tab", { name: "Groups", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Settings", exact: true })).toBeVisible();
  expect(state.settingsReads).toBe(0);
  expect(state.listReads).toBe(0);
});

test.describe("Keenetic policy settings", { tag: "@entware_kn" }, () => {
  test.skip(!keenetic, "Keenetic-only bundle");

  test("enables, configures include/exclude policy, saves, and disables when RCI is down", async ({
    page,
  }) => {
    const state = await mockBackend(page);
    await page.goto("/");
    await expect(page.getByRole("tab", { name: "Groups", exact: true })).toBeVisible();
    // Policy endpoints must not be queried before opening the Settings tab.
    expect(state.settingsReads).toBe(0);
    expect(state.listReads).toBe(0);

    await page.getByRole("tab", { name: "Settings", exact: true }).click();

    const enableSwitch = page.locator("#keenetic-policy-enabled");
    await expect(enableSwitch).toBeVisible();
    await expect(enableSwitch).toHaveAttribute("aria-checked", "false");

    await enableSwitch.click();
    await expect(enableSwitch).toHaveAttribute("aria-checked", "true");

    const modeSwitch = page.locator("#keenetic-policy-mode");
    await modeSwitch.click();
    await expect(modeSwitch).toHaveAttribute("aria-checked", "true");

    const policyTrigger = page.locator("#keenetic-policy-select");
    await expect(policyTrigger).toBeVisible();
    await expect(policyTrigger).toHaveText("VPN");
    await expect(modeSwitch).toHaveAccessibleName("Processing mode");

    const saveButton = page.locator(".page-controls #save-policy");
    await expect(saveButton).toHaveAccessibleName("Save Changes");
    await saveButton.click();
    await expect.poll(() => state.writes).toBe(1);
    expect(state.settings).toEqual({ enabled: true, policy_id: "Policy0", mode: "exclude" });

    // Persistence failure keeps notice visible and allows retry.
    state.diskFailure = true;
    await modeSwitch.click();
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Changes are applied but not saved to disk." }),
    ).toBeVisible();

    // Disabling succeeds even when RCI is unavailable.
    state.diskFailure = false;
    state.listFailure = true;
    await enableSwitch.click();
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await expect.poll(() => state.settings.enabled).toBe(false);
  });

  test("unsaved policy edits survive a visit to DNS settings", async ({ page }) => {
    const state = await mockBackend(page);
    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await page.locator("#keenetic-policy-enabled").click();
    await page.locator("#keenetic-policy-mode").click();
    await page.getByRole("tab", { name: "DNS interception", exact: true }).click();
    await expect(page.locator("#dns-proxy-title")).toBeVisible();
    await page.getByRole("tab", { name: "Keenetic", exact: true }).click();
    await expect(page.locator("#keenetic-policy-enabled")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#keenetic-policy-mode")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#save-policy")).toBeEnabled();
    expect(state.writes).toBe(0);
    expect(state.settingsReads).toBe(1);
  });

  test("Ctrl+S saves only the active settings section and preserves the hidden draft", async ({
    page,
  }) => {
    const state = await mockBackend(page);
    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await page.locator("#keenetic-policy-enabled").click();
    await page.getByRole("tab", { name: "DNS interception", exact: true }).click();

    const toggle = page.getByRole("switch", {
      name: "Intercept DNS queries to external servers",
      exact: true,
    });
    await toggle.click();
    await page.keyboard.press("Control+s");
    await expect.poll(() => state.dnsWrites).toBe(1);
    await expect(page.locator("#save-dns-proxy")).toBeDisabled();
    expect(state.writes).toBe(0);

    await toggle.click();
    await page.getByRole("tab", { name: "Keenetic", exact: true }).click();
    await expect(page.locator("#keenetic-policy-enabled")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#save-policy")).toBeEnabled();
    await page.keyboard.press("Control+s");
    await expect.poll(() => state.writes).toBe(1);
    await expect(page.locator("#save-policy")).toBeDisabled();
    expect(state.dnsWrites).toBe(1);
    expect(state.dnsSettings.interceptAll).toBe(true);

    await page.getByRole("tab", { name: "DNS interception", exact: true }).click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.locator("#save-dns-proxy")).toBeEnabled();
  });

  for (const width of [1280, 390]) {
    test(`router policy is beside the switches on desktop and below on mobile (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const state = await mockBackend(page);
      await page.goto("/");
      const menu = page.locator(".mobile-dropdown-btn");
      await expect(menu).toBeAttached();
      if (await menu.isVisible()) await menu.click();
      await page.getByRole("tab", { name: "Settings", exact: true }).click();
      await page.getByRole("switch", { name: "Use policy based filter" }).click();
      const mode = page.getByRole("switch", { name: "Processing mode" });
      const picker = page.getByLabel("Router policy", { exact: true });
      await expect(picker).toBeVisible();
      const field = await picker.boundingBox();
      const toggle = await mode.boundingBox();
      if (!field || !toggle) throw new Error("Policy controls are hidden");
      if (width === 390) {
        expect(field.y).toBeGreaterThan(toggle.y + toggle.height);
      } else {
        expect(field.x).toBeGreaterThan(width / 2);
        expect(field.y).toBeLessThan(toggle.y + toggle.height);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await picker.click();
      await page.getByRole("option", { name: /Gaming.*Policy1/ }).click();
      await page.getByRole("button", { name: "Save Changes", exact: true }).click();
      await expect.poll(() => state.settings.policy_id).toBe("Policy1");
    });
  }

  test("dims unavailable policy in select without redundant unavailable suffix", async ({
    page,
  }) => {
    await mockBackend(page, { enabled: true, policy_id: "PolicyMissing", mode: "include" });
    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();

    const policyWrap = page.locator(".policy-settings .select-wrap");
    const policyTrigger = page.locator("#keenetic-policy-select");
    await expect(policyWrap).toHaveClass(/missing/);
    await expect(policyTrigger).toHaveText("PolicyMissing");
    await expect(page.locator("#keenetic-policy-select-hint")).toHaveText(
      "The filter will become active when the policy is available.",
    );

    await policyTrigger.click();
    await page.getByRole("option", { name: /Unready.*Policy2/ }).click();
    await expect(policyWrap).toHaveClass(/missing/);
    await expect(policyTrigger).toHaveText("Unready");
  });
});
