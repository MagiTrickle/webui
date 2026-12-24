import { expect, test } from "bun:test";

import { readDnsProxySnapshot } from "../../../src/magitrickle/modules/dns/config";

const snapshot = () => ({
  settings: { interceptAll: false, interceptExclude: ["192.168.1.2", "fd00::/64"] },
  revision: "v1",
  context: {
    mode: "auto",
    disableRemap53: false,
    link: ["br0"],
    host: { address: "::", port: 3553 },
    upstream: { address: "127.0.0.1", port: 53 },
  },
  runtime: { mode: "nfqueue" },
});

test("DNS interception accepts canonical snapshot and applied persistence error envelope", () => {
  const value = snapshot();
  expect(readDnsProxySnapshot(value)).toEqual(value);
  expect(readDnsProxySnapshot({ ...value, code: "PERSISTENCE_FAILED", applied: true })).toEqual(
    value,
  );
});

test("DNS interception rejects malformed acknowledgement instead of clearing draft", () => {
  const value = snapshot();
  for (const bad of [
    undefined,
    {},
    { ...value, revision: "" },
    { ...value, settings: { interceptAll: "true", interceptExclude: [] } },
    { ...value, settings: { interceptAll: true, interceptExclude: ["resolver.lan"] } },
    { ...value, runtime: { mode: "auto" } },
  ]) {
    expect(() => readDnsProxySnapshot(bad)).toThrow("Invalid DNS interception settings response.");
  }
});
