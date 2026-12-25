import { expect, test } from "bun:test";
import { safeParse } from "valibot";

import {
  canonicalDnsSource,
  dnsExclusionsSchema,
  isDnsSource,
  normalizeDnsExclusions,
  parseDnsExclusions,
} from "../../../src/mt-c/modules/settings/general/dns-interception";

for (const value of [
  "192.168.1.2",
  "10.0.0.1/8",
  "0.0.0.0/0",
  "2001:db8::2",
  "fd00::/64",
  "::1/128",
  "::/0",
  "::ffff:192.0.2.1",
]) {
  test(`DNS source exclusion accepts ${value}`, () => expect(isDnsSource(value)).toBe(true));
}
for (const value of [
  "",
  "router.lan",
  "localhost",
  "1.2.3",
  "192.168.01.2",
  "256.1.2.3",
  "10.0.0.1/33",
  "::/129",
  "::/",
  "::/-1",
  "::/64/1",
  "::gg",
  "1:2:3",
  "fe80::1%br0",
  "[::1]",
  "1.2.3.4/255.255.255.0",
  "192.168.1.2 -j ACCEPT",
  "1.2.3.4\n",
]) {
  test(`DNS source exclusion rejects ${JSON.stringify(value)}`, () =>
    expect(isDnsSource(value)).toBe(false));
}
test("source list parses commas and lines and enforces its 128-entry bound", () => {
  expect(parseDnsExclusions(" 192.168.1.2,\nfd00::2  192.168.2.0/24\n")).toEqual([
    "192.168.1.2",
    "fd00::2",
    "192.168.2.0/24",
  ]);
  expect(
    safeParse(
      dnsExclusionsSchema,
      Array.from({ length: 128 }, () => "::1"),
    ).success,
  ).toBe(true);
  expect(
    safeParse(
      dnsExclusionsSchema,
      Array.from({ length: 129 }, () => "::1"),
    ).success,
  ).toBe(false);
});

test("network canonicalization matches save semantics for both IP families", () => {
  const values: Record<string, string> = {
    "192.168.2.129/24": "192.168.2.0/24",
    "192.168.2.2/32": "192.168.2.2",
    "2001:0DB8:0000:0001::ABCD/64": "2001:db8:0:1::/64",
    "2001:DB8::1/128": "2001:db8::1",
    "::ffff:192.0.2.129/120": "::ffff:c000:200/120",
    "1:2:3:4:5:6:7:8/0": "::/0",
  };
  for (const [input, expected] of Object.entries(values))
    expect(canonicalDnsSource(input)).toBe(expected);
  expect(
    normalizeDnsExclusions(["2001:DB8::1", "192.168.1.2/32", "2001:db8::1", "192.168.1.129/24"]),
  ).toEqual(["192.168.1.0/24", "192.168.1.2", "2001:db8::1"]);
  for (const input of ["::/064", "10.0.0.1/00"]) expect(isDnsSource(input)).toBe(false);
});
