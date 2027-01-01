import { expect, type Page, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

import { mockStoppedJournal } from "./fixtures/stopped-journal";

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
    listReads: 0,
    clientsReads: 0,
    settingsReads: 0,
    clients: { "192.168.10.37": "Vaultwarden" } as Record<string, string>,
    tokenConfigured: false,
    tokenValue: "",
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
    if (path === "/keenetic/clients") {
      state.clientsReads++;
      await route.fulfill({
        status: state.listFailure ? 502 : 200,
        json: state.listFailure ? { error: "RCI is unavailable" } : { clients: state.clients },
      });
      return;
    }
    if (path === "/keenetic/token") {
      if (req.method() === "PUT") {
        const body = req.postDataJSON() as { token?: string };
        state.tokenValue = body.token ?? "";
        state.tokenConfigured = state.tokenValue !== "";
      } else if (req.method() === "DELETE") {
        state.tokenValue = "";
        state.tokenConfigured = false;
      }
      await route.fulfill({ json: { configured: state.tokenConfigured } });
      return;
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
  await mockStoppedJournal(page);

  return state;
}

test("generic Settings opens DNS queries without loading Keenetic policies", async ({ page }) => {
  test.skip(keenetic, "generic build only");
  const state = await mockBackend(page);
  await page.goto("/");
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("tab")).toHaveText(["Routing", "Settings"]);
  await nav.getByRole("tab", { name: "Settings" }).click();
  const tabs = page.getByRole("tablist", { name: "Settings" });
  await expect(tabs.getByRole("tab")).toHaveText(["DNS queries"]);
  await expect(page.getByRole("region", { name: "DNS queries" })).toBeVisible();
  expect(state.settingsReads).toBe(0);
  expect(state.listReads).toBe(0);
  expect(state.clientsReads).toBe(0);
});

test.describe("Keenetic policy settings", { tag: "@entware_kn" }, () => {
  test.skip(!keenetic, "Keenetic-only bundle");

  test("Keenetic imports and exports groups and subscriptions without saving the policy draft", async ({
    page,
  }) => {
    await mockBackend(page);
    await page.route("**/subscriptions/rules?*", (route) => route.fulfill({ json: { rules: [] } }));
    const puts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "PUT") puts.push(new URL(request.url()).pathname);
    });
    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("tabpanel", { name: "Settings", exact: true });
    const policy = settings.getByRole("tab", { name: "Keenetic" });
    await expect(policy).toHaveAttribute("aria-selected", "true");
    const enabled = settings.getByRole("switch", { name: "Use policy based filter" });
    await enabled.click();
    await expect(settings.getByLabel("Router policy", { exact: true })).toHaveText("VPN");

    const config = {
      groups: [
        {
          id: "12345678",
          name: "Work",
          rules: [],
          color: "#123456",
          enable: true,
          interface: "nwg0",
        },
      ],
      subscriptions: [
        {
          id: "87654321",
          name: "Blocklist",
          interface: "nwg0",
          enable: true,
          url: "https://example.org/list.txt",
          interval: 86400,
        },
      ],
    };
    const choosing = page.waitForEvent("filechooser");
    await settings.getByRole("button", { name: "Import Config" }).click();
    const chooser = await choosing;
    await chooser.setFiles({
      name: "transfer.mtrickle",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(config)),
    });
    const dialog = page.getByRole("dialog", { name: "Import Config" });
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByText("Config imported: 2", { exact: true })).toBeVisible();

    const downloading = page.waitForEvent("download");
    await settings.getByRole("button", { name: "Export Config" }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe("config.mtrickle");
    const exported = JSON.parse(await readFile(await download.path(), "utf8"));
    expect(exported).toMatchObject({
      groups: [{ name: "Work" }],
      subscriptions: [{ name: "Blocklist", url: config.subscriptions[0].url }],
    });
    await expect(policy).toHaveAttribute("aria-selected", "true");
    await expect(enabled).toBeChecked();
    await expect(settings.getByLabel("Router policy", { exact: true })).toHaveText("VPN");
    await expect(settings.getByRole("button", { name: "Save Changes" })).toBeEnabled();
    expect(puts).toEqual([]);
  });

  test("restores DNS queries without fetching a hidden policy or starting recording", async ({
    page,
  }) => {
    const state = await mockBackend(page);
    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    const policy = page.getByRole("tab", { name: "Keenetic", exact: true });
    await policy.focus();
    await page.keyboard.press("ArrowRight");
    const dns = page.getByRole("tab", { name: "DNS queries", exact: true });
    await expect(dns).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => state.settingsReads).toBe(1);
    await page.reload();
    await expect(page.getByRole("tab", { name: "Settings", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(dns).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", { name: "Start recording" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByText("DNS recording is off")).toBeVisible();
    expect(state.settingsReads).toBe(1);
    await policy.click();
    await expect.poll(() => state.settingsReads).toBe(2);
  });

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

    await page.getByRole("tab", { name: "DNS queries", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save Changes" })).toBeHidden();
    await page.keyboard.press("Control+s");
    await page.getByRole("tab", { name: "Routing", exact: true }).click();
    await expect(page.getByRole("tabpanel", { name: "Groups", exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("tab", { name: "DNS queries" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.getByRole("tab", { name: "Keenetic", exact: true }).click();
    expect(state.settingsReads).toBe(1);
    await expect(modeSwitch).toHaveAttribute("aria-checked", "true");
    await expect(policyTrigger).toHaveText("VPN");
    expect(state.writes).toBe(0);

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

  test("saves and removes Keenetic RCI access token via shared Save button", async ({ page }) => {
    const state = await mockBackend(page);
    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();

    const input = page.locator("#keenetic-rci-token");
    await expect(input).toBeVisible();
    await expect(input).toHaveAttribute("type", "text");

    await input.fill("demo-rci-token");

    const readsBefore = state.listReads;
    const saveButton = page.locator(".page-controls #save-policy");
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
    await expect.poll(() => state.tokenValue).toBe("demo-rci-token");
    await expect(input).toHaveValue("");
    await expect.poll(() => state.listReads).toBeGreaterThan(readsBefore);

    const removeButton = page.getByRole("button", { name: "Remove", exact: true });
    await expect(removeButton).toBeVisible();
    await removeButton.click();
    await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
    await saveButton.click();
    await expect.poll(() => state.tokenConfigured).toBe(false);
    await expect(removeButton).toHaveCount(0);
  });

  test("resolves client IPs to Keenetic names in the DNS journal", async ({ page }) => {
    const longName = "iPhone 17".repeat(8);
    const state = await mockBackend(page);
    state.clients["192.168.10.88"] = longName;
    await page.route("**/system/dns/capture", (route) =>
      route.fulfill({
        json: {
          enabled: true,
          capacity: 50000,
          count: 3,
          memory_limit: 1048576,
          memory_used: 1048576,
          dropped: 0,
        },
      }),
    );
    await page.route("**/dns/journal", (route) =>
      route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body:
          `event: hello\ndata: ${JSON.stringify({ enabled: true, capacity: 50000, size: 50000, count: 3, memory_limit: 1048576, memory_used: 1048576, dropped: 0, resumed: false })}\n\n` +
          `id: kn01:1\nevent: entry\ndata: ${JSON.stringify({ id: 1, retained_from: 1, memory_used: 1048576, time: Date.UTC(2026, 11, 2, 12, 0, 1), client: "192.168.10.37:53124", network: "udp", name: "vault.example.org", type: "A", rcode: "NOERROR", answers: [], matches: [] })}\n\n` +
          `id: kn01:2\nevent: entry\ndata: ${JSON.stringify({ id: 2, retained_from: 1, memory_used: 1048576, time: Date.UTC(2026, 11, 2, 12, 0, 2), client: "192.168.10.99:53125", network: "udp", name: "other.example.org", type: "A", rcode: "NOERROR", answers: [], matches: [] })}\n\n` +
          `id: kn01:3\nevent: entry\ndata: ${JSON.stringify({ id: 3, retained_from: 1, memory_used: 1048576, time: Date.UTC(2026, 11, 2, 12, 0, 3), client: "192.168.10.88:53126", network: "udp", name: "long.example.org", type: "A", rcode: "NOERROR", answers: [], matches: [] })}\n\n`,
      }),
    );

    await page.goto("/");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    expect(state.clientsReads).toBe(0);

    await page.getByRole("tab", { name: "DNS queries", exact: true }).click();
    await expect.poll(() => state.clientsReads).toBe(1);

    const vaultRow = page.locator(".journal-page .entry").filter({ hasText: "vault.example.org" });
    await expect(vaultRow.locator(".client-name")).toHaveText("Vaultwarden");
    await expect(vaultRow.locator(".client-address")).toHaveText("192.168.10.37");
    await vaultRow.click();
    await expect(page.locator(".journal-page .details dd").nth(1)).toHaveText(
      "Vaultwarden · 192.168.10.37:53124 · UDP",
    );

    const otherRow = page.locator(".journal-page .entry").filter({ hasText: "other.example.org" });
    await expect(otherRow.locator(".client-name")).toHaveText("192.168.10.99");

    await page.locator('.journal-page [data-select-trigger][aria-label="Device"]').click();
    const longOption = page.getByRole("option", {
      name: new RegExp(`${longName}.*192\\.168\\.10\\.88`),
    });
    const shortOption = page.getByRole("option", { name: /Vaultwarden.*192\.168\.10\.37/ });
    await expect(longOption).toBeVisible();
    const longBox = await longOption.boundingBox();
    const shortBox = await shortOption.boundingBox();
    if (!longBox || !shortBox) throw new Error("Device dropdown options are hidden");
    expect(longBox.height).toBeLessThanOrEqual(shortBox.height + 2);
    await expect(longOption.locator(".option-label")).toHaveAttribute("title", longName);
    await page.keyboard.press("Escape");

    await page.getByRole("searchbox").fill("vaultwarden");
    await expect(page.locator(".journal-page .entry")).toHaveCount(1);
    await expect(vaultRow).toBeVisible();
  });
});
