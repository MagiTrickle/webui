import { test } from "bun:test";
import { strict as assert } from "node:assert";

import { journalRuleOverride, type JournalRules } from "../../../src/shared/modules/journal/data";

const group = (id: string, priority?: number): JournalRules["groups"][number] => ({
  id,
  name: id,
  enable: true,
  interface: "eth0",
  priority,
  rules: [],
});

test("journal warnings compare group priorities before their list order", () => {
  const rules = { groups: [group("first", 301), group("second", 300)] };
  assert.deepEqual(journalRuleOverride({ kind: "group", id: "first" }, "second", rules), {
    kind: "group",
    id: "first",
    name: "first",
  });
  assert.equal(journalRuleOverride({ kind: "group", id: "second" }, "first", rules), null);
});

test("equal group priorities favor the later group, including legacy defaults", () => {
  const rules = { groups: [group("first"), group("second", 300)] };
  assert.deepEqual(journalRuleOverride({ kind: "group", id: "second" }, "first", rules), {
    kind: "group",
    id: "second",
    name: "second",
  });
  assert.equal(journalRuleOverride({ kind: "group", id: "first" }, "second", rules), null);
  assert.equal(journalRuleOverride({ kind: "group", id: "first" }, "first", rules), null);
});

test("a subscription overrides a group only at a strictly higher priority", () => {
  for (const priority of [299, 300, 301]) {
    const subscription = { id: "subscription", name: "Blocklist", priority };
    const result = journalRuleOverride({ kind: "subscription", id: subscription.id }, "group", {
      groups: [group("group", 300)],
      subscriptions: [subscription],
    });
    assert.deepEqual(
      result,
      priority === 301 ? { kind: "subscription", id: subscription.id, name: "Blocklist" } : null,
    );
  }
});

test("missing priorities use the shared group and subscription defaults", () => {
  const winner = { kind: "subscription" as const, id: "subscription" };
  const subscriptions = [{ id: "subscription", name: "Blocklist" }];
  assert.equal(
    journalRuleOverride(winner, "group", { groups: [group("group")], subscriptions }),
    null,
  );
  assert.deepEqual(
    journalRuleOverride(winner, "group", { groups: [group("group", 99)], subscriptions }),
    { ...winner, name: "Blocklist" },
  );
});

test("missing query context or stale selection and winner IDs produce no warning", () => {
  const rules = { groups: [group("group")] };
  assert.equal(journalRuleOverride(undefined, "group", rules), null);
  assert.equal(journalRuleOverride({ kind: "group", id: "group" }, "deleted", rules), null);
  assert.equal(journalRuleOverride({ kind: "group", id: "deleted" }, "group", rules), null);
  assert.equal(journalRuleOverride({ kind: "subscription", id: "deleted" }, "group", rules), null);
});
