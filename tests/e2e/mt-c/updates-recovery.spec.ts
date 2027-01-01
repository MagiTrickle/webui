import { expect, type Page, test } from "@playwright/test";

import type { UpdateStatus } from "../../../src/mt-c/modules/updates/releases";
import { generalSettings } from "../../mocks/general-settings";
import { openMobileNavigation } from "./fixtures/navigation";

const reconnectNotice = "Waiting for the router to reconnect. This can take several minutes.";

const job = (stage: UpdateStatus["stage"]): UpdateStatus => ({
  stage,
  job_id: "a".repeat(32),
  tag: "2.0.0",
  target_version: "2.0.0",
  target_revision: 1,
});

async function setup(page: Page, beforeQueue?: Promise<void>) {
  const state = {
    status: { stage: "idle" } as UpdateStatus,
    installed: "1.0.0",
    release: "2.0.0",
    previewRelease: "4.0.0",
    assetSuffix: "test.ipk",
    offline: false,
    emptyReleases: false,
    failedInfoReads: 0,
    infoReads: 0,
    releaseReads: 0,
    betaOnSecondPage: false,
    statusReads: 0,
    failedStatusReads: 0,
    installs: 0,
  };
  await page.route("**/auth", (route) => route.fulfill({ json: { enabled: false } }));
  await page.route("**/groups?with_rules=true", (route) => route.fulfill({ json: { groups: [] } }));
  await page.route("**/interfaces", (route) => route.fulfill({ json: { interfaces: [] } }));
  await page.route("**/system/update", (route) => {
    state.infoReads++;
    if (state.failedInfoReads > 0) {
      state.failedInfoReads--;
      return route.abort("connectionfailed");
    }
    return route.fulfill({
      json: {
        installed_version: state.installed,
        installed_revision: 1,
        asset_suffix: state.assetSuffix,
        can_install: true,
        reason: "",
      },
    });
  });
  await page.route("**/system/update/status", (route) => {
    state.statusReads++;
    if (state.failedStatusReads > 0) {
      state.failedStatusReads--;
      return route.abort("connectionfailed");
    }
    return route.fulfill({ json: state.status });
  });
  await page.route("**/system/update/install", async (route) => {
    state.installs++;
    if (beforeQueue) await beforeQueue;
    state.status = job("downloading");
    return route.fulfill({ status: 202, json: { job_id: "a".repeat(32), stage: "queued" } });
  });
  await page.route("https://api.github.com/**", (route) => {
    state.releaseReads++;
    const url = new URL(route.request().url());
    const second = state.betaOnSecondPage && url.searchParams.get("page") === "2";
    expect(url.search).toBe(second ? "?per_page=2&page=2" : "?per_page=2");
    if (state.offline) return route.fulfill({ status: 503, json: {} });
    if (state.emptyReleases) return route.fulfill({ json: [] });
    const name = `mt-c_${state.release}-1_${state.assetSuffix}`;
    const previewName = `mt-c_${state.previewRelease}-1_${state.assetSuffix}`;
    const downloadBase = "https://github.com/MagiTrickle/mt-c/releases/download";
    const releases = [
      {
        id: 100,
        tag_name: state.release,
        draft: false,
        prerelease: false,
        published_at: "2026-10-09T00:00:00Z",
        assets: [
          {
            name,
            browser_download_url: `${downloadBase}/${state.release}/${name}`,
            state: "uploaded",
            size: 123,
            digest: `sha256:${"a".repeat(64)}`,
          },
        ],
      },
      {
        id: 101,
        tag_name: state.previewRelease,
        draft: false,
        prerelease: true,
        published_at: "2026-10-10T00:00:00Z",
        assets: [
          {
            name: previewName,
            browser_download_url: `${downloadBase}/${state.previewRelease}/${previewName}`,
            state: "uploaded",
            size: 123,
            digest: `sha256:${"a".repeat(64)}`,
          },
        ],
      },
    ];
    const json = !state.betaOnSecondPage
      ? releases
      : second
        ? [releases[1]]
        : [
            releases[0],
            { ...releases[0], id: 99, tag_name: "1.5.0", published_at: "2026-10-01T00:00:00Z" },
          ];
    return route.fulfill({ json });
  });
  return state;
}

// The route counter changes before Chromium receives the network error.
async function expectStatusFailure(page: Page, trigger: () => Promise<void>) {
  await Promise.all([
    page.waitForEvent("requestfailed", {
      predicate: (request) => request.url().endsWith("/system/update/status"),
      timeout: 5000,
    }),
    trigger(),
  ]);
}

async function openPopup(page: Page) {
  await page.getByRole("button", { name: /Software update:/ }).click();
  const popup = page.getByRole("dialog", { name: "Software update", exact: true });
  await expect(popup).toBeVisible();
  return popup;
}

test("retry a failed release check without reloading or installing anything", async ({ page }) => {
  const state = await setup(page);
  state.offline = true;
  await page.goto("/");
  const popup = await openPopup(page);
  const retry = popup.getByRole("button", { name: "Check for updates", exact: true });
  await expect(retry).toBeEnabled();
  const attempts = state.releaseReads;
  state.offline = false;
  await retry.click();
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  expect(state.releaseReads).toBe(attempts + 1);
  expect(state.infoReads).toBe(2); // Manual Retry rereads the router build.
  expect(state.installs).toBe(0);
  await page.keyboard.press("Escape");
  await openPopup(page);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  expect(state.releaseReads).toBe(attempts + 1); // Reopening reuses this page's result.
});

test("page load fetches both channels; popup and dev switch never refetch", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/");
  // The page loads the same release list for both stable and preview.
  await expect.poll(() => state.releaseReads).toBe(1);
  const popup = await openPopup(page);
  await expect(popup.getByRole("link", { name: "2.0.0 · Release notes" })).toBeVisible();

  // A newly published release is only discovered by a fresh page load,
  // never silently fetched by the popup or a channel switch.
  state.release = "3.0.0";
  state.previewRelease = "5.0.0";
  await page.keyboard.press("Escape");
  await openPopup(page);
  await expect(popup.getByRole("link", { name: "2.0.0 · Release notes" })).toBeVisible();
  const toggle = popup.getByRole("switch", { name: "beta" });
  await toggle.click();
  await expect(popup.getByRole("link", { name: "4.0.0 · Release notes" })).toBeVisible();
  await toggle.click();
  await expect(popup.getByRole("link", { name: "2.0.0 · Release notes" })).toBeVisible();
  expect(state.releaseReads).toBe(1);

  await page.reload();
  await expect.poll(() => state.releaseReads).toBe(2);
  const reloaded = await openPopup(page);
  await expect(reloaded.getByRole("link", { name: "3.0.0 · Release notes" })).toBeVisible();
  await reloaded.getByRole("switch", { name: "beta" }).click();
  await expect(reloaded.getByRole("link", { name: "5.0.0 · Release notes" })).toBeVisible();
  expect(state.releaseReads).toBe(2);
  expect(state.installs).toBe(0);
});

test("only the first switch to a missing beta fetches another page", async ({ page }) => {
  const state = await setup(page);
  state.betaOnSecondPage = true;
  await page.goto("/");
  const popup = await openPopup(page);
  const toggle = popup.getByRole("switch", { name: "beta" });
  const stable = popup.getByRole("link", { name: "2.0.0 · Release notes" });
  const dev = popup.getByRole("link", { name: "4.0.0 · Release notes" });
  await expect(stable).toBeVisible();
  expect(state.releaseReads).toBe(1);
  await toggle.click();
  await expect(dev).toBeVisible();
  await toggle.click();
  await expect(stable).toBeVisible();
  await toggle.click();
  await expect(dev).toBeVisible();
  expect(state.releaseReads).toBe(2);
  expect(state.installs).toBe(0);
});

test("empty GitHub release lists never claim the router is up to date", async ({ page }) => {
  const state = await setup(page);
  state.emptyReleases = true;
  await page.goto("/");
  const popup = await openPopup(page);
  await expect(popup.getByText("No releases found for this channel")).toBeVisible();
  await expect(popup.getByRole("button", { name: "Up to date" })).toHaveCount(0);
  expect(state.installs).toBe(0);
});

test("a failed post-install version read retries only GET and keeps installation disabled", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  const popup = await openPopup(page);
  await popup.getByRole("button", { name: "Update", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  state.installed = "2.0.0";
  state.failedInfoReads = 1;
  state.status = { stage: "idle" }; // new daemon has no persisted success record
  await expect.poll(() => state.infoReads).toBeGreaterThanOrEqual(2);
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  await expect(
    popup.getByText("Installed version could not be confirmed", { exact: true }),
  ).toHaveCount(0);
  await expect(popup.getByRole("button", { name: "Up to date", exact: true })).toBeDisabled({
    timeout: 10000,
  });
  await expect(
    popup.getByText("Installed version could not be confirmed", { exact: true }),
  ).toHaveCount(0);
  expect(state.infoReads).toBeGreaterThanOrEqual(3);
  expect(state.installs).toBe(1);
});

test("a delayed restart shows a waiting message after 20s and clears it on success", async ({
  page,
}) => {
  await page.clock.install();
  const state = await setup(page);
  await page.goto("/");
  const popup = await openPopup(page);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  state.failedStatusReads = 6;
  await expectStatusFailure(page, () =>
    popup.getByRole("button", { name: "Update", exact: true }).click(),
  );
  for (const delay of [3000, 4000, 5000, 6000]) {
    await expectStatusFailure(page, () => page.clock.fastForward(delay));
    await expect(popup.getByText(reconnectNotice)).toHaveCount(0);
    await expect(
      popup.getByText("Installed version could not be confirmed", { exact: true }),
    ).toHaveCount(0);
  }
  await expectStatusFailure(page, () => page.clock.fastForward(7000));
  expect(state.failedStatusReads).toBe(0);
  await expect(popup.getByText(reconnectNotice)).toBeVisible();
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  await expect(
    popup.getByText("Installed version could not be confirmed", { exact: true }),
  ).toHaveCount(0);
  state.installed = "2.0.0";
  state.status = { stage: "idle" };
  await page.clock.fastForward(8000);
  await expect(popup.getByRole("button", { name: "Up to date", exact: true })).toBeDisabled();
  await expect(popup.getByText(reconnectNotice)).toHaveCount(0);
  await expect(
    popup.getByText("Installed version could not be confirmed", { exact: true }),
  ).toHaveCount(0);
  expect(state.installs).toBe(1);
});

test("reopening while the router is offline keeps the pending install and waits for GET", async ({
  page,
}) => {
  // This page starts polling during mount, before the popup is opened.
  await page.clock.install({ time: new Date("2026-01-01T11:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T12:00:00Z"));
  const state = await setup(page);
  state.failedStatusReads = 2;
  state.failedInfoReads = 1;
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "mt-c.update-pending.v1",
      JSON.stringify({ tag: "2.0.0", version: "2.0.0", revision: 1 }),
    ),
  );
  await page.goto("/");
  const popup = await openPopup(page);
  await expect.poll(() => state.failedInfoReads).toBe(0);
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  await expect(popup.getByText("Update check failed")).toHaveCount(0);
  await expectStatusFailure(page, () => page.clock.fastForward(25_000));
  await expect(popup.getByText(reconnectNotice)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("mt-c.update-pending.v1"))).toBeTruthy();
  state.installed = "2.0.0";
  await page.clock.fastForward(5000);
  await expect(popup.getByRole("button", { name: "Up to date", exact: true })).toBeDisabled();
  await expect(popup.getByText(reconnectNotice)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("mt-c.update-pending.v1"))).toBeNull();
  expect(state.installs).toBe(0);
});

test("reopening during a job which then fails restores the manual retry candidate", async ({
  page,
}) => {
  const state = await setup(page);
  state.status = job("downloading");
  await page.goto("/");
  const popup = await openPopup(page);
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  await expect.poll(() => state.infoReads).toBeGreaterThanOrEqual(1);
  state.status = { ...job("failed"), error: "Package download failed" };
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled({
    timeout: 10000,
  });
  expect(state.releaseReads).toBe(1);
  await popup.getByRole("button", { name: "Update", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  expect(state.installs).toBe(1);
});

test("dev channel selects locally and preference survives reload", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/");
  let popup = await openPopup(page);
  const toggle = popup.getByRole("switch", { name: "beta" });
  await expect(popup.getByRole("link", { name: "2.0.0 · Release notes" })).toBeVisible();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(popup.getByRole("link", { name: "4.0.0 · Release notes" })).toBeVisible();
  await toggle.click();
  await expect(popup.getByRole("link", { name: "2.0.0 · Release notes" })).toBeVisible();
  await toggle.click();
  const countBeforeReload = state.releaseReads;
  expect(countBeforeReload).toBe(1);

  await page.reload();
  popup = await openPopup(page);
  await expect(popup.getByRole("switch", { name: "beta" })).toBeChecked();
  await expect(popup.getByRole("link", { name: "4.0.0 · Release notes" })).toBeVisible();
  expect(state.releaseReads).toBe(countBeforeReload + 1);
  expect(state.infoReads).toBe(2);
});

test("update popup remains inside the mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/");
  const popup = await openPopup(page);
  const bounds = await popup.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
});

test("reconnect after daemon restart confirms version without a persisted job", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  let popup = await openPopup(page);
  await popup.getByRole("button", { name: "Update", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();
  state.status = { stage: "installing", external: true };
  await page.reload();
  popup = await openPopup(page);
  await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();
  state.installed = "2.0.0";
  state.status = { stage: "idle" };
  await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled({ timeout: 10000 });
  expect(state.installs).toBe(1);
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("mt-c.update-pending.v1")))
    .toBeNull();
});

test("a free installer lock with an unchanged version is not success", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/");
  const popup = await openPopup(page);
  await popup.getByRole("button", { name: "Update", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();
  state.status = { stage: "idle" };
  await expect(
    popup.getByText("Update could not be confirmed; check the package manager from CLI"),
  ).toBeVisible({ timeout: 10000 });
  await expect(popup.getByRole("button", { name: "Up to date" })).toHaveCount(0);
  expect(state.installs).toBe(1);
});

test("a delayed status GET cannot overwrite the accepted installation", async ({ page }) => {
  const state = await setup(page);
  let heldStatus: import("@playwright/test").Route | null = null;
  await page.route("**/system/update/status", (route) => {
    if (!heldStatus) {
      heldStatus = route;
      return; // Hold the initial pre-install GET until after the POST.
    }
    return route.fulfill({ json: state.status });
  });
  await page.goto("/");
  await expect.poll(() => heldStatus !== null).toBe(true);
  const popup = await openPopup(page);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  await popup.getByRole("button", { name: "Update", exact: true }).click();
  await expect.poll(() => state.installs).toBe(1);
  await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();

  await heldStatus!.fulfill({ json: { stage: "idle" } });
  await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();
  await expect(
    popup.getByText("Update could not be confirmed; check the package manager from CLI"),
  ).toHaveCount(0);

  state.installed = "2.0.0";
  state.status = { stage: "idle" };
  await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled({
    timeout: 10000,
  });
  expect(state.installs).toBe(1);
});

test("manual Retry rereads the installed version after an interrupted connection", async ({
  page,
}) => {
  const state = await setup(page);
  state.offline = true;
  await page.goto("/");
  const popup = await openPopup(page);
  const retry = popup.getByRole("button", { name: "Check for updates", exact: true });
  await expect(retry).toBeEnabled();
  expect(state.infoReads).toBe(1);

  state.installed = "2.0.0";
  state.offline = false;
  await retry.click();
  await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled();
  expect(state.infoReads).toBe(2);
  expect(state.installs).toBe(0);
});

for (const manager of ["opkg", "apk"] as const) {
  test(`${manager} failure survives a replaced binary and reload, then permits an explicit retry`, async ({
    page,
  }) => {
    const state = await setup(page);
    state.assetSuffix = manager === "opkg" ? "test.ipk" : "test.apk";
    await page.goto("/");
    let popup = await openPopup(page);
    await popup.getByRole("button", { name: "Update", exact: true }).click();
    await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();

    // Unpacking can replace the binary before a package's post-install fails.
    // Matching /system/update's version must never override the failed result.
    state.installed = "2.0.0";
    const output = `${manager}: package configuration failed\n<image src=x onerror=alert(1)>\nНе найден пакет iptables\n`;
    state.status = {
      ...job("failed"),
      error: "Package installation failed",
      output,
      exit_code: manager === "opkg" ? 255 : 1,
    };
    await expect(popup.getByRole("alert")).toContainText(output.trim(), { timeout: 10000 });
    await expect(popup.getByRole("alert")).toContainText(`Exit code: ${state.status.exit_code}`);
    await expect(popup.getByRole("button", { name: "Up to date" })).toHaveCount(0);
    await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
    await expect(popup.locator("image, img, script")).toHaveCount(0);
    expect(state.installs).toBe(1);

    await page.reload();
    popup = await openPopup(page);
    await expect(popup.getByRole("alert")).toContainText(output.trim());
    await expect(popup.getByRole("alert")).toContainText(`Exit code: ${state.status.exit_code}`);
    await expect(popup.getByRole("button", { name: "Up to date" })).toHaveCount(0);
    await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
    expect(state.installs).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem("mt-c.update-pending.v1"))).toBeNull();

    await popup.getByRole("button", { name: "Update", exact: true }).click();
    await expect(popup.getByRole("button", { name: "Updating…" })).toBeDisabled();
    await expect(popup.getByRole("alert")).toHaveCount(0);
    state.status = { ...job("succeeded"), exit_code: 0 };
    await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled({
      timeout: 10000,
    });
    expect(state.installs).toBe(2);
  });
}

test("a long configuration save keeps one install request pending until HTTP 202", async ({
  page,
}) => {
  await page.clock.install();
  let finishSave!: () => void;
  const saving = new Promise<void>((resolve) => {
    finishSave = resolve;
  });
  const state = await setup(page, saving);
  await page.goto("/");
  const popup = await openPopup(page);
  const button = popup.getByRole("button", { name: "Update", exact: true });
  await expect(button).toBeEnabled();
  const reads = state.statusReads;
  try {
    await button.click();
    await expect.poll(() => state.installs).toBe(1);
    await page.clock.fastForward(195_000);
    await expect(popup.getByText(/could not.*confirm/i)).toHaveCount(0);
    expect(state.statusReads).toBe(reads);
  } finally {
    finishSave();
  }
  await expect.poll(() => state.statusReads).toBeGreaterThan(reads);
  await expect(popup.getByRole("status")).toContainText(/downloading/i);
  state.installed = "2.0.0";
  state.status = job("succeeded");
  await page.clock.fastForward(3000);
  await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled();
  expect(state.installs).toBe(1);
});

test("a lost install response times out and recovers by GET without repeating the POST", async ({
  page,
}) => {
  await page.clock.install();
  let finishRequest!: () => void;
  const response = new Promise<void>((resolve) => {
    finishRequest = resolve;
  });
  const state = await setup(page, response);
  await page.goto("/");
  const popup = await openPopup(page);
  try {
    await popup.getByRole("button", { name: "Update", exact: true }).click();
    await expect.poll(() => state.installs).toBe(1);
    state.status = job("downloading");
    await page.clock.fastForward(10 * 60_000);
    await expect(popup.getByRole("status")).toContainText(/downloading/i);
    await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
    state.installed = "2.0.0";
    state.status = job("succeeded");
    await page.clock.fastForward(3000);
    await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled();
    expect(state.installs).toBe(1);
  } finally {
    finishRequest();
  }
});

test("a long router restart can reconnect after 30 refused status reads", async ({ page }) => {
  test.setTimeout(90000);
  await page.clock.install();
  const state = await setup(page);
  await page.goto("/");
  const popup = await openPopup(page);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  state.failedStatusReads = 30;
  await expectStatusFailure(page, () =>
    popup.getByRole("button", { name: "Update", exact: true }).click(),
  );
  for (let attempt = 1; attempt < 30; attempt++) {
    await expectStatusFailure(page, () => page.clock.fastForward(15_000));
  }
  expect(state.failedStatusReads).toBe(0);
  state.installed = "2.0.0";
  state.status = job("succeeded");
  await page.clock.fastForward(10000);
  await expect(popup.getByRole("button", { name: "Up to date" })).toBeDisabled();
  expect(state.installs).toBe(1);
});

test("manual status refresh recovers a package-manager failure after reconnect polling expires", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.clock.install();
  const state = await setup(page);
  await page.goto("/");
  const popup = await openPopup(page);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  state.failedStatusReads = 3;
  await expectStatusFailure(page, () =>
    popup.getByRole("button", { name: "Update", exact: true }).click(),
  );
  await expectStatusFailure(page, () => page.clock.fastForward(34 * 60_000));
  await expect(popup.getByText(reconnectNotice)).toBeVisible();
  await expectStatusFailure(page, () => page.clock.fastForward(61_000));
  expect(state.failedStatusReads).toBe(0);
  await expect(popup.getByText(reconnectNotice)).toHaveCount(0);
  await expect(
    popup.getByText("Update could not be confirmed; check the package manager from CLI"),
  ).toBeVisible();
  state.installed = "2.0.0";
  state.status = {
    ...job("failed"),
    error: "Package installation failed",
    output: "Collected errors:\n * satisfy_dependencies_for: Cannot satisfy iptables dependency.\n",
    exit_code: 255,
  };
  await popup.getByRole("button", { name: "Check for updates", exact: true }).click();
  await expect(popup.getByRole("alert")).toContainText("Cannot satisfy iptables dependency.");
  await expect(popup.getByRole("button", { name: "Up to date" })).toHaveCount(0);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  expect(state.installs).toBe(1);
});

test("long package-manager diagnostics stay readable inside the mobile popup", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page);
  const output = `opkg: ${"package-name-".repeat(100)}\n${"detail\n".repeat(100)}`;
  state.status = { ...job("failed"), error: "Package installation failed", output, exit_code: 255 };
  await page.goto("/");
  const popup = await openPopup(page);
  await expect(popup.getByRole("alert")).toContainText(output.trim());
  const bounds = await popup.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  expect(await popup.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

for (const width of [1280, 390]) {
  test(`routing startup failure keeps settings and update access at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const state = await setup(page);
    state.status = {
      stage: "failed",
      error: "Service is running in recovery mode",
    };
    const error = "Cannot prepare routing tables (not found); routing is unavailable";
    await page.route("**/api/v1/system/settings", (route) =>
      route.fulfill({
        json: {
          settings: generalSettings(),
          revision: "1".repeat(64),
          operation: { id: "", state: "failed", target_revision: "", error },
        },
      }),
    );
    await page.route(/\/api\/v1\/(groups|profiles|subscriptions)(\?|$)/, (route) =>
      route.fulfill({ status: 404, json: { error: "Not found" } }),
    );
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    const popup = await openPopup(page);
    await expect(popup.getByRole("alert")).toContainText("Service is running in recovery mode");
    await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
    await expect(popup.getByRole("button", { name: "Up to date", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await openMobileNavigation(page);
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "General", exact: true }).click();
    await expect(
      page.getByRole("textbox", { name: "Upstream DNS server", exact: true }),
    ).toBeEnabled();
    await expect(page.locator("#general")).toHaveAttribute("data-application-state", "failed");
    await page.getByRole("button", { name: "Settings need attention", exact: true }).click();
    const details = page.getByRole("dialog", { name: "Settings need attention", exact: true });
    await expect(details.getByRole("alert")).toContainText(error);
    await page.keyboard.press("Escape");
    await page
      .getByRole("switch", { name: "Show all interfaces in selectors", exact: true })
      .click();
    await page.locator("#save-settings").click();
    const confirmation = page.getByRole("dialog", { name: "Apply general settings?", exact: true });
    await expect(confirmation).toContainText(
      "DNS routing may be temporarily unavailable while settings are being applied.",
    );
    await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(state.installs).toBe(0);
    expect(errors).toEqual([]);
  });
}
