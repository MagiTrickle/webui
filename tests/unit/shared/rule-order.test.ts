import { test } from "bun:test";
import { strict as assert } from "node:assert";

import { restoreGroupRulesOrder } from "../../../src/shared/modules/groups/rule-order";

test("restores a large list in place and keeps new rules after the original rows", () => {
  const original = Array.from({ length: 150_000 }, (_, index) => ({ id: String(index) }));
  const added = { id: "new" };
  const rules = [added, ...original.toReversed()];
  const group = { rules };
  assert.ok(
    restoreGroupRulesOrder(
      group,
      original.map((rule) => rule.id),
    ),
  );
  assert.equal(group.rules, rules);
  assert.equal(rules.length, original.length + 1);
  assert.ok(original.every((rule, index) => rules[index] === rule));
  assert.equal(rules.at(-1), added);
});

test("publishes one complete order and preserves every row even with duplicate legacy IDs", () => {
  const first = { id: "duplicate", rule: "first" };
  const second = { id: "duplicate", rule: "second" };
  const last = { id: "last", rule: "last" };
  const group = { rules: [first, second, last] };
  let calls = 0;
  const changed = restoreGroupRulesOrder(
    group,
    ["missing", "last", "duplicate", "duplicate"],
    (target, items) => {
      calls++;
      assert.equal(target, group.rules);
      assert.equal(items[0], last);
      assert.equal(items.length, target.length);
      assert.deepEqual(new Set(items), new Set(target));
    },
  );
  assert.ok(changed);
  assert.equal(calls, 1);
  assert.equal(
    restoreGroupRulesOrder(group, ["missing"], () => assert.fail()),
    false,
  );
});
