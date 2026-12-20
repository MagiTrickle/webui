import { test } from "bun:test";
import assert from "node:assert/strict";
import { parse } from "valibot";

import { parseConfig } from "../../src/magitrickle/types";
import { GroupSchema, SubscriptionSchema } from "../../src/mt-c/types";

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
  assert.equal(c.priority, 123);
  assert.equal(c.rules[0].name, "example");
  assert(!("profile" in go));
  assert(!("priority" in go));
  assert(!("name" in go.rules[0]));
  for (const value of [c, go]) {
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
