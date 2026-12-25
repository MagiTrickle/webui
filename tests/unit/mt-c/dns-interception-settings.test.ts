import { expect, test } from "bun:test";

import {
  buildGeneralSettings,
  readSettingsSnapshot,
  sameSettings,
  settingsToDraft,
} from "../../../src/mt-c/modules/settings/general/config";
import { generalSettings } from "../../mocks/general-settings";

function snapshot(settings = generalSettings()) {
  return readSettingsSnapshot({ settings, revision: "1", operation: null });
}

test("old settings snapshots omit interception fields in unrelated saves", () => {
  const settings = generalSettings();
  delete settings.dnsProxy.interceptAll;
  delete settings.dnsProxy.interceptExclude;
  const draft = settingsToDraft(snapshot(settings).settings);
  draft.logLevel = "debug";
  const built = buildGeneralSettings(draft);
  expect(built.errors).toEqual({});
  expect(built.settings?.dnsProxy).not.toHaveProperty("interceptAll");
  expect(built.settings?.dnsProxy).not.toHaveProperty("interceptExclude");
});

test("catchall and exclusions round-trip and survive inactive modes", () => {
  const draft = settingsToDraft(snapshot().settings);
  draft.interceptAll = true;
  draft.interceptExclude = "192.168.1.2, fd00::2\n10.0.0.0/8";
  for (const dnsMode of ["proxy", "nfqueue"]) {
    draft.dnsMode = dnsMode;
    for (const interceptDns of [false, true]) {
      draft.interceptDns = interceptDns;
      const built = buildGeneralSettings(draft);
      expect(built.errors).toEqual({});
      expect(built.settings?.dnsProxy.interceptAll).toBe(true);
      expect(built.settings?.dnsProxy.interceptExclude).toEqual([
        "10.0.0.0/8",
        "192.168.1.2",
        "fd00::2",
      ]);
      expect(settingsToDraft(built.settings!).interceptExclude).toBe(
        "10.0.0.0/8\n192.168.1.2\nfd00::2",
      );
    }
  }
});

test("bad exclusion is attached to the editor even in a dormant mode", () => {
  const draft = settingsToDraft(snapshot().settings);
  draft.dnsMode = "nfqueue";
  draft.interceptExclude = "192.168.1.2, local-dns.lan";
  expect(buildGeneralSettings(draft).errors.interceptExclude).toBe(
    "Enter IPv4 or IPv6 addresses or CIDR networks.",
  );
});

test("active catchall requires an interface and a compatible wildcard listener", () => {
  const draft = settingsToDraft(snapshot().settings);
  draft.interceptAll = true;
  draft.links = "";
  draft.dnsAddress = "127.0.0.1";
  expect(buildGeneralSettings(draft).errors).toEqual({
    links: "Select at least one DNS interception interface.",
    dnsAddress: "Use :: for all interfaces, or 0.0.0.0 with IPv6 processing disabled.",
  });
  draft.links = "br0";
  draft.dnsAddress = "0.0.0.0";
  expect(buildGeneralSettings(draft).errors.dnsAddress).toBeDefined();
  draft.ipv6 = false;
  expect(buildGeneralSettings(draft).errors).toEqual({});
  draft.ipv6 = true;
  draft.dnsMode = "nfqueue";
  expect(buildGeneralSettings(draft).errors).toEqual({});
});

test("canonical backend reply confirms the requested exclusion networks", () => {
  const draft = settingsToDraft(snapshot().settings);
  draft.interceptAll = true;
  draft.interceptExclude = "2001:0DB8::1/128, 192.168.2.42/24, ::ffff:c000:201, 2001:db8::1";
  const submitted = buildGeneralSettings(draft).settings!;
  const reply = generalSettings();
  reply.dnsProxy.interceptAll = true;
  reply.dnsProxy.interceptExclude = ["192.168.2.0/24", "2001:db8::1", "::ffff:192.0.2.1"];
  expect(
    sameSettings(
      readSettingsSnapshot({ settings: reply, revision: "2", operation: null }).settings,
      submitted,
    ),
  ).toBe(true);
});
