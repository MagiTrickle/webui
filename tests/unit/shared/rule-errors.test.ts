import { test } from "bun:test";
import { strict as assert } from "node:assert";

import { ruleErrors } from "../../../src/shared/modules/rule-errors";

test("a closed error menu never visits rules, selection reuses the source index", () => {
  const rules = Array.from({ length: 100000 }, (_, i) => ({
    id: String(i),
    type: "domain",
    rule: "ok.example.org",
  }));
  rules[99999].rule = "bad..example.org";
  let visits = 0;
  const jumps: [string, string, number][] = [];
  const data = [
    { id: "other", rules },
    { id: "panel", rules },
  ];
  const menu = ruleErrors(
    {
      tracker: { rawData: data },
      dataRevision: 0,
      isRuleValid(panelId, rule) {
        assert.equal(panelId, "panel");
        visits++;
        return rule.rule !== "bad..example.org";
      },
      focus: { open: (...args) => jumps.push(args) },
    },
    1,
  );
  assert.equal(visits, 0);
  const items = menu.items();
  assert.equal(visits, 100000);
  assert.deepEqual(items, [
    { ruleId: "99999", ruleType: "domain", rulePattern: "bad..example.org", index: 99999 },
  ]);
  menu.select(items[0]);
  assert.deepEqual(jumps, [["panel", "99999", 99999]]);
  assert.equal(visits, 100000);
  rules[99999].rule = "ok.example.org";
  assert.deepEqual(menu.items(), []);
});

test("empty drafts are skipped and invalid rule numbers follow the current order", () => {
  const rules = [
    { id: "blank", type: "domain", rule: " " },
    { id: "error", type: "subnet", rule: "300.0.0.1/24" },
  ];
  const menu = ruleErrors(
    {
      tracker: { rawData: [{ id: "panel", rules }] },
      dataRevision: 0,
      focus: { open() {} },
    },
    0,
  );
  assert.deepEqual(
    menu.items().map((item) => item.index),
    [1],
  );
  rules.reverse();
  assert.deepEqual(
    menu.items().map((item) => item.index),
    [0],
  );
  rules.shift();
  assert.deepEqual(menu.items(), []);
});
