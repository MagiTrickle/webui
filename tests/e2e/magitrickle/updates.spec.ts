import { expect, test, type Page } from "@playwright/test";

import type { UpdateStatus } from "../../../src/shared/modules/updates/releases";

async function setup(page: Page) {
  const state = {
    status: { stage: "idle" } as UpdateStatus,
    installed: "0.9.3",
    assetSuffix: "entware_aarch64-3.10_kn.ipk",
    installs: 0,
    releaseReads: 0,
  };
  await page.route("**/auth", (route) => route.fulfill({ json: { enabled: false } }));
  await page.route("**/groups?with_rules=true", (route) => route.fulfill({ json: { groups: [] } }));
  await page.route("**/interfaces", (route) => route.fulfill({ json: { interfaces: [] } }));
  await page.route("**/system/update", (route) =>
    route.fulfill({
      json: {
        installed_version: state.installed,
        installed_revision: 1,
        asset_suffix: state.assetSuffix,
        can_install: true,
        reason: "",
      },
    }),
  );
  await page.route("**/system/update/status", (route) => route.fulfill({ json: state.status }));
  await page.route("**/system/update/install", (route) => {
    state.installs++;
    state.status = {
      stage: "downloading",
      job_id: "a".repeat(32),
      tag: "Prerelease",
      target_version: "0.9.4~git20261224123127.b4f9d12",
      target_revision: 1,
    };
    return route.fulfill({ status: 202, json: { job_id: "a".repeat(32), stage: "queued" } });
  });
  await page.route("https://api.github.com/**", (route) => {
    state.releaseReads++;
    expect(route.request().url()).toContain("releases?per_page=100");
    const stableName = `magitrickle_0.9.3-1_${state.assetSuffix}`;
    const devName = `magitrickle_0.9.4.git20261224123127.b4f9d12-1_${state.assetSuffix}`;
    const base = "https://github.com/MagiTrickle/MagiTrickle/releases/download";
    return route.fulfill({
      json: [
        {
          id: 100,
          tag_name: "0.9.3",
          draft: false,
          prerelease: false,
          published_at: "2026-12-20T12:00:00Z",
          assets: [
            {
              name: stableName,
              browser_download_url: `${base}/0.9.3/${stableName}`,
              state: "uploaded",
              size: 123,
              digest: `sha256:${"a".repeat(64)}`,
            },
          ],
        },
        {
          id: 101,
          tag_name: "Prerelease",
          draft: false,
          prerelease: true,
          published_at: "2026-12-24T12:33:06Z",
          assets: [
            {
              name: devName,
              browser_download_url: `${base}/Prerelease/${devName}`,
              state: "uploaded",
              size: 123,
              digest: `sha256:${"b".repeat(64)}`,
            },
          ],
        },
      ],
    });
  });
  return state;
}

test("switches to dev prerelease channel and starts update", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/");

  const version = page.getByRole("button", { name: /Software update:/ });
  await version.click();
  const popup = page.getByRole("dialog", { name: "Software update", exact: true });
  await expect(popup).toBeVisible();
  await expect(popup.getByRole("button", { name: "Up to date", exact: true })).toBeDisabled();
  await expect(popup.getByRole("link", { name: "0.9.3 · Release notes" })).toBeVisible();

  await popup.getByRole("switch", { name: "beta" }).click();
  await expect(popup.getByRole("link", { name: "Prerelease · Release notes" })).toBeVisible();
  await expect(version).toHaveAccessibleName(/New version available/);
  await expect(version.locator(".version-dot")).toHaveClass(/\bavailable\b/);
  await expect(popup.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
  expect(state.releaseReads).toBe(1);

  await popup.getByRole("button", { name: "Update", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Updating…", exact: true })).toBeDisabled();
  expect(state.installs).toBe(1);
});
