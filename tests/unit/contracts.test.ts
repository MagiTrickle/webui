import { test } from "bun:test";
import assert from "node:assert/strict";
import { parse } from "valibot";

import { parseConfig } from "../../src/magitrickle/types";
import { exportSnapshot } from "../../src/mt-c/modules/config-transfer/model";
import { GroupSchema, SubscriptionSchema } from "../../src/mt-c/types";
import { installSvelteRunesMocks } from "../mocks/setup-svelte-runes";

installSvelteRunesMocks();
const { decodePortable } = await import("../../src/mt-c/modules/config-transfer/adapter");

const group = {
  id: "0123abcd",
  name: "test",
  interface: "wan",
  profile: "work",
  priority: 123,
  rules: [{ id: "11223344", rule: "example.org", name: "example" }],
};
const subscription = {
  ...group,
  url: "https://example.org/sub.txt",
  overrides: [{ rule: "example.org", enable: false }],
};

test("group import keeps C routing fields and only exposes supported fields to Go", () => {
  const c = parse(GroupSchema, group);
  const go = parseConfig(JSON.stringify({ groups: [group] })).groups[0];
  assert.equal(c.profile, "work");
  assert.equal(c.rules[0].name, "example");
  assert(!("profile" in go));
  assert(!("name" in go.rules[0]));
  for (const value of [c, go]) {
    assert.equal(value.priority, 123);
    const { id, enable, type, rule } = value.rules[0];
    assert.deepEqual(
      { id, enable, type, rule },
      {
        id: "11223344",
        enable: true,
        type: "namespace",
        rule: "example.org",
      },
    );
  }
});

test("both products omit subscription rule names, only C keeps overrides", () => {
  const c = parse(SubscriptionSchema, subscription);
  const go = parseConfig(JSON.stringify({ subscriptions: [subscription] })).subscriptions[0];
  assert.deepEqual(c.overrides, subscription.overrides);
  assert(!("overrides" in go));
  assert.deepEqual(go.rules, c.rules);
  assert(!("name" in c.rules[0]));
});

test("a config without priorities gets the defaults, an invalid priority is rejected", () => {
  const { priority: _, ...oldGroup } = group;
  const { priority: __, ...oldSubscription } = subscription;
  const go = parseConfig(JSON.stringify({ groups: [oldGroup], subscriptions: [oldSubscription] }));
  assert.equal(go.groups[0].priority, 300);
  assert.equal(go.subscriptions[0].priority, 100);
  for (const priority of [0, 1000, 1.5, "300"]) {
    assert.throws(() => parseConfig(JSON.stringify({ groups: [{ ...group, priority }] })));
    assert.throws(() =>
      parseConfig(JSON.stringify({ subscriptions: [{ ...subscription, priority }] })),
    );
  }
});

test("priorities survive the transfer between the products", () => {
  const snapshot = {
    groups: [parse(GroupSchema, group)],
    subscriptions: [{ ...parse(SubscriptionSchema, subscription), priority: 456 }],
    profiles: [],
    settings: {},
  };
  const go = parseConfig(JSON.stringify(exportSnapshot(snapshot, { application: "mt-c" })));
  assert.equal(go.groups[0].priority, 123);
  assert.equal(go.subscriptions[0].priority, 456);
  const c = decodePortable(JSON.stringify(go));
  assert.equal(c.groups![0].priority, 123);
  assert.equal(c.subscriptions![0].priority, 456);
});
