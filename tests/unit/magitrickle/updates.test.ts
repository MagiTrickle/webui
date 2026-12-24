import assert from "node:assert/strict";
import { test } from "bun:test";

import {
  candidate,
  compareVersions,
  pickRelease,
  releaseWeb,
  type BuildInfo,
  type Release,
  type UpdateConfig,
  type UpdateStatus,
} from "../../../src/shared/modules/updates/releases.ts";

const config: UpdateConfig = {
  repo: "MagiTrickle/MagiTrickle",
  packagePrefix: "magitrickle",
  storagePrefix: "magitrickle",
  allowPrereleaseTags: true,
  devBadge: true,
};

const web = releaseWeb(config.repo);

const info: BuildInfo = {
  installed_version: "0.9.3",
  installed_revision: 1,
  asset_suffix: "entware_aarch64-3.10_kn.ipk",
  can_install: true,
  reason: "",
};

function makeRelease(tag: string, prerelease = false, assetName?: string): Release {
  const name = assetName ?? `magitrickle_${tag}-1_${info.asset_suffix}`;
  return {
    id: prerelease ? 2 : 1,
    tag_name: tag,
    name: tag,
    body: "",
    published_at: prerelease ? "2026-12-24T12:00:00Z" : "2026-12-20T12:00:00Z",
    draft: false,
    prerelease,
    assets: [
      {
        name,
        browser_download_url: `${web}/download/${tag}/${name}`,
        state: "uploaded",
        size: 300000,
        digest: `sha256:${"a".repeat(64)}`,
      },
    ],
  };
}

test("switching from stable to dev prerelease highlights as newer and resolves package", () => {
  const dev = makeRelease("0.9.4-dev1", true);
  const result = candidate(dev, info, undefined, config);
  assert.equal(result.newer, true);
  assert.ok(result.asset);
  assert.equal(result.reason, "");
});

test("downgrade from dev to older stable release is not offered", () => {
  const stable = makeRelease("0.9.3", false);
  const devInfo: BuildInfo = { ...info, installed_version: "0.9.4-dev1" };
  const result = candidate(stable, devInfo, undefined, config);
  assert.equal(result.newer, false);
  assert.equal(result.asset, null);
  assert.equal(result.reason, "");
});

test("OpenWrt APK git snapshot prerelease matches _pre asset naming", () => {
  const apkInfo: BuildInfo = {
    ...info,
    asset_suffix: "openwrt_aarch64_cortex-a53.apk",
  };
  const tag = "0.9.4~git20261224120000.abcdef0";
  const assetName = `magitrickle_0.9.4_pre20261224120000-r1_${apkInfo.asset_suffix}`;
  const result = candidate(makeRelease(tag, true, assetName), apkInfo, undefined, config);
  assert.equal(result.newer, true);
  assert.equal(result.asset?.name, assetName);
});

test("non-version Prerelease tag resolves version from matching asset name", () => {
  const assetName = `magitrickle_0.9.4-1_${info.asset_suffix}`;
  const prerelease = makeRelease("Prerelease", true, assetName);
  const result = candidate(prerelease, info, undefined, config);
  assert.equal(result.newer, true);
  assert.equal(result.asset?.name, assetName);
  assert.equal(result.version, "0.9.4");
  assert.equal(result.revision, 1);
  assert.equal(result.reason, "");

  const upToDate = candidate(
    prerelease,
    { ...info, installed_version: "0.9.4" },
    undefined,
    config,
  );
  assert.equal(upToDate.newer, false);
  assert.equal(upToDate.asset, null);

  // GitHub replaces '~' with '.' in uploaded asset filenames
  const gitAssetName = `magitrickle_0.9.4.git20261224123127.b4f9d12-1_${info.asset_suffix}`;
  const gitPrerelease = makeRelease("Prerelease", true, gitAssetName);
  const gitUpgrade = candidate(gitPrerelease, info, undefined, config);
  assert.equal(gitUpgrade.newer, true);
  assert.equal(gitUpgrade.asset?.name, gitAssetName);
  assert.equal(gitUpgrade.version, "0.9.4~git20261224123127.b4f9d12");

  const gitSame = candidate(
    gitPrerelease,
    { ...info, installed_version: "0.9.4~git20261224123127.b4f9d12" },
    undefined,
    config,
  );
  assert.equal(gitSame.newer, false);
  assert.equal(gitSame.asset, null);
});

test("OpenWrt APK _pre snapshot compares cleanly against installed ~git version and supports retry", () => {
  const apkInfo: BuildInfo = {
    ...info,
    installed_version: "0.9.4~git20261224123127.b4f9d12",
    asset_suffix: "openwrt_aarch64_cortex-a53.apk",
  };
  const newerAsset = `magitrickle_0.9.4_pre20261225000000-r1_${apkInfo.asset_suffix}`;
  const newerRelease = makeRelease("Prerelease", true, newerAsset);
  const upgrade = candidate(newerRelease, apkInfo, undefined, config);
  assert.equal(upgrade.newer, true);
  assert.equal(upgrade.asset?.name, newerAsset);

  const sameAsset = `magitrickle_0.9.4_pre20261224123127-r1_${apkInfo.asset_suffix}`;
  const sameRelease = makeRelease("Prerelease", true, sameAsset);
  assert.equal(candidate(sameRelease, apkInfo, undefined, config).asset, null);

  const failed: UpdateStatus = {
    stage: "failed",
    job_id: "a".repeat(32),
    tag: "Prerelease",
    target_version: "0.9.4_pre20261224123127",
    target_revision: 1,
    error: "Package installation failed",
  };
  const retry = candidate(sameRelease, apkInfo, failed, config);
  assert.equal(retry.newer, false);
  assert.equal(retry.asset?.name, sameAsset);
});

test("prerelease numeric tags use natural ordering", () => {
  assert.equal(compareVersions("0.9.4-dev10", "0.9.4-dev2", 1, 1, true), 1);
  assert.equal(compareVersions("0.9.4-dev2", "0.9.4-dev10", 1, 1, true), -1);
  assert.equal(
    compareVersions("0.9.4_pre20261225000000", "0.9.4~git20261224123127.b4f9d12", 1, 1, true),
    1,
  );
  assert.equal(
    compareVersions("0.9.4_pre20261224123127", "0.9.4~git20261224123127.b4f9d12", 1, 1, true),
    0,
  );
});

test("rolling Prerelease uses uploaded asset updated_at to beat older stable releases", () => {
  const rolling = makeRelease(
    "Prerelease",
    true,
    `magitrickle_0.9.5.git20270102100000.abcdef0-1_${info.asset_suffix}`,
  );
  rolling.published_at = "2026-12-24T12:22:21Z";
  rolling.assets[0].updated_at = "2027-01-02T10:00:00Z";

  const stable = makeRelease("0.9.4", false);
  stable.published_at = "2026-12-30T12:00:00Z";

  assert.equal(pickRelease([rolling, stable], true)?.tag_name, "Prerelease");
  assert.equal(pickRelease([rolling, stable], false)?.tag_name, "0.9.4");

  rolling.assets[0].updated_at = "2026-12-25T10:00:00Z";
  assert.equal(pickRelease([rolling, stable], true)?.tag_name, "0.9.4");
});
