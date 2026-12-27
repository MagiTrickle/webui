import { test } from "bun:test";
import assert from "node:assert/strict";

import { cloneGroupsWithNewIds, prepareRuleImport } from "../../../src/shared/modules/groups/bulk";
import { createIdAllocator } from "../../../src/shared/utils/id";
import { installSvelteRunesMocks } from "../../mocks/setup-svelte-runes";

installSvelteRunesMocks();
const { ChangeTracker } = await import("../../../src/shared/utils/change-tracker.svelte");

const group = (id: string, ...ids: string[]) => ({
  id,
  rules: ids.map((id, index) => ({ id, rule: "rule" + index })),
});

test("a generated ID cannot collide with an existing or newly allocated ID", () => {
  const sequence = ["00000001", "00000002", "00000002", "00000003"];
  const allocate = createIdAllocator({
    reserved: new Set(["00000001"]),
    generate: () => sequence.shift()!,
  });
  assert.equal(allocate(), "00000002");
  assert.equal(allocate("00000002"), "00000003");
  assert.equal(allocate("00000004"), "00000004");
});

test("cloning config groups replaces repeated IDs across the complete batch", async () => {
  const source = [group("a", "a", "a"), group("a", "a")];
  const cloned = await cloneGroupsWithNewIds(source, new ChangeTracker([group("a", "b")]));
  const ids = cloned.flatMap((g) => [g.id, ...g.rules.map((r) => r.id)]);
  assert.equal(new Set([...ids, "a", "b"]).size, 7);
  assert.ok(ids.every((id) => /^[0-9a-f]{8}$/.test(id)));
  assert.deepEqual(source, [group("a", "a", "a"), group("a", "a")]);
});

test("rule imports reserve IDs across other groups and publish once in source order", async () => {
  const tracker = new ChangeTracker([group("one", "saved"), group("two", "taken")]);
  const target = tracker.data[0].rules;
  const revision = tracker.revision;
  const rules = group("incoming", "taken", "two", "free", "free", "").rules;
  const prepared = await prepareRuleImport(tracker, target, rules, {});
  assert.equal(target.length, 1);
  assert.equal(tracker.revision, revision);
  prepared.commit();
  assert.equal(tracker.revision, revision + 1);
  assert.equal(tracker.data[0].rules, target);
  assert.deepEqual(
    target.map((item) => item.rule),
    [...rules.map((item) => item.rule), "rule0"],
  );
  assert.equal(new Set([...target.map((item) => item.id), "one", "two", "taken", ""]).size, 10);
  assert.equal(target[2].id, "free");
  assert.equal(rules[0].id, "taken");
  target.splice(0, rules.length);
  assert.equal(tracker.isDirty, false);
});

for (const operation of ["replaceDraft", "rebase"]) {
  test("can import rules into an unsaved group after " + operation, async () => {
    const tracker = new ChangeTracker([group("saved")]);
    if (operation === "replaceDraft") tracker.replaceDraft([group("new"), group("saved")]);
    else {
      tracker.data.unshift(group("new"));
      tracker.rebase([group("saved")]);
    }
    const target = tracker.data[0].rules;
    const prepared = await prepareRuleImport(tracker, target, group("g", "r").rules, {});
    prepared.commit();
    assert.equal(tracker.data[0].id, "new");
    assert.equal(tracker.data[0].rules[0].id, "r");
    tracker.data.shift();
    assert.equal(tracker.isDirty, false);
  });
}

test("replacing groups keeps the previous editor intact until a valid commit", async () => {
  const tracker = new ChangeTracker([group("saved")]);
  const target = tracker.data;
  const prepared = await tracker.prepareArrayImport(target, [group("new")], { replace: true });
  assert.deepEqual(target, [group("saved")]);
  target.push(group("edit"));
  assert.throws(() => prepared.commit(), /Draft changed/);
  assert.deepEqual(target, [group("saved"), group("edit")]);
  (await tracker.prepareArrayImport(target, [], { replace: true })).commit();
  assert.equal(target.length, 0);
  assert.equal(tracker.isDirty, true);
});

test("import cannot silently reuse a deleted baseline ID for a different rule", async () => {
  const tracker = new ChangeTracker([group("saved", "99887766")]);
  const target = tracker.data[0].rules;
  target.pop();
  const incoming = [{ id: "99887766", rule: "different.example" }];
  (await prepareRuleImport(tracker, target, incoming, {})).commit();
  assert.notEqual(target[0].id, incoming[0].id);
  assert.equal(tracker.isDirty, true);
  assert.equal(tracker.changes.deleted[0].id, "99887766");
  assert.equal(tracker.changes.added[0].rule, "different.example");
});
