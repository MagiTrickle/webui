import { describe, it } from "bun:test";
import assert from "node:assert";

import {
  restoreGroupRulesOrder,
  sortGroupRules,
  toConfigPayload,
} from "../../../src/mt-c/modules/groups/groups-data";
import type { Group, Rule } from "../../../src/mt-c/types";

const makeRule = (id: string, name = id, pattern = `${id}.example.com`): Rule => ({
  id,
  enable: true,
  name,
  rule: pattern,
  type: "domain",
});

const makeGroup = (id: string, rules: Rule[] = []): Group => ({
  priority: 300,
  id,
  name: `group-${id}`,
  color: "#ffffff",
  interface: "all",
  enable: true,
  rules,
});

describe("Groups data API", () => {
  it("sorts and restores rule order", () => {
    const group = makeGroup("g1", [
      makeRule("r1", "a", "beta.example"),
      makeRule("r2", "z", "alpha.example"),
    ]);
    const initialOrder = group.rules.map((rule) => rule.id);

    sortGroupRules(group, "pattern", "asc");
    assert.strictEqual(group.rules[0].rule, "alpha.example");

    const restored = restoreGroupRulesOrder(group, initialOrder);
    assert.strictEqual(restored, true);
    assert.deepStrictEqual(
      group.rules.map((rule) => rule.id),
      initialOrder,
    );
  });

  it("keeps rules added after sorting when restoring manual order", () => {
    const group = makeGroup("g1", [
      makeRule("r1", "a", "beta.example"),
      makeRule("r2", "z", "alpha.example"),
      makeRule("r3", "gamma"),
    ]);
    const initialOrder = group.rules.map((rule) => rule.id);

    sortGroupRules(group, "pattern", "asc");
    group.rules.unshift(makeRule("r4", "delta"));
    sortGroupRules(group, "pattern", "desc");

    const restored = restoreGroupRulesOrder(group, initialOrder);
    assert.strictEqual(restored, true);
    assert.deepStrictEqual(
      group.rules.map((rule) => rule.id),
      ["r1", "r2", "r3", "r4"],
    );
  });

  it("creates detached config payload", () => {
    const groups = [makeGroup("g1", [makeRule("r1")])];
    const payload = toConfigPayload(groups);

    payload.groups[0].name = "mutated";

    assert.strictEqual(groups[0].name, "group-g1");
  });
});
