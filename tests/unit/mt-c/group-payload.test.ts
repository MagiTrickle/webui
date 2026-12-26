import { test } from "bun:test";
import { strict as assert } from "node:assert";

import { prepareGroupSave, readGroups } from "../../../src/mt-c/modules/groups/group-payload";
import type { Group } from "../../../src/mt-c/types";

const buildGroupUpdate = (...args: Parameters<typeof prepareGroupSave>) =>
  prepareGroupSave(...args).payload;

const large = (): Group => ({
  id: "aabbccdd",
  name: "group",
  color: "#ffffff",
  interface: "eth0",
  enable: true,
  priority: 300,
  rules: Array.from({ length: 50000 }, (_, i) => ({
    id: (i + 1).toString(16).padStart(8, "0"),
    name: "",
    rule: `item${i}.example.com`,
    type: "namespace",
    enable: true,
  })),
});
test("50k group metadata and one-rule edits do not resend rule arrays", () => {
  const group = large();
  const baseline = structuredClone(group.rules);
  group.name = "renamed";
  let payload = buildGroupUpdate(group, baseline);
  assert(!("rules" in payload));
  assert(JSON.stringify(payload).length < 512);
  group.rules[49999].name = "edited";
  payload = buildGroupUpdate(group, baseline);
  assert("ruleChanges" in payload);
  assert.equal(payload.ruleChanges.length, 1);
  assert.equal(payload.ruleChanges[0].previous.name, "");
  assert(JSON.stringify(payload).length < 1024);
});
test("new/imported/reordered groups preserve full desired rule order", () => {
  const group = large();
  const baseline = structuredClone(group.rules);
  assert("rules" in buildGroupUpdate(group, undefined));
  group.rules.reverse();
  const payload = buildGroupUpdate(group, baseline);
  assert("rules" in payload);
  assert.equal(payload.rules[0].id, baseline[49999].id);
});

test("group priority updates preserve profiles and allow switching to a direct route", () => {
  const group = large();
  const baseline = structuredClone(group.rules);
  group.priority = 900;
  group.profile = "shared";
  const metadata = buildGroupUpdate(group, baseline);
  assert.equal(metadata.priority, 900);
  assert.equal(metadata.profile, "shared");
  assert(!("rules" in metadata));
  assert.equal(buildGroupUpdate(group, undefined).priority, 900);
  group.profile = undefined;
  group.interface = "eth1";
  const direct = JSON.parse(JSON.stringify(buildGroupUpdate(group, baseline)));
  assert.equal(direct.priority, 900);
  assert.equal(direct.interface, "eth1");
  assert(!("profile" in direct));
  assert.deepEqual(direct.ruleChanges, []);
});

test("blank drafts are omitted before choosing a patch or a full replacement", () => {
  const group = large();
  group.rules = group.rules.slice(0, 2);
  const baseline = structuredClone(group.rules);
  const blank = { ...group.rules[0], id: "cccccccc", name: " ", rule: "  " };
  group.rules.unshift(blank);
  group.rules[1].enable = false;
  const patch = buildGroupUpdate(group, baseline);
  assert("ruleChanges" in patch);
  assert.deepEqual(
    patch.ruleChanges.map((change) => change.id),
    [baseline[0].id],
  );

  group.rules[1].rule = "";
  const replacement = buildGroupUpdate(group, baseline);
  assert("rules" in replacement);
  assert.deepEqual(replacement.rules, [baseline[1]]);
  group.rules = [blank];
  const created = buildGroupUpdate(group, undefined);
  assert("rules" in created);
  assert.deepEqual(created.rules, []);
  assert.deepEqual(group.rules, [blank]);
});

test("legacy rule names survive pattern edits, reordering and replacement", () => {
  const group = large();
  group.rules = group.rules.slice(0, 2);
  const [legacy, unnamed] = group.rules;
  legacy.name = " Старое имя ";
  const baseline = structuredClone(group.rules);
  legacy.rule = "new.example.com";
  unnamed.enable = false;
  const patch = buildGroupUpdate(group, baseline);
  assert("ruleChanges" in patch);
  assert.deepEqual(
    patch.ruleChanges.map(({ name, previous }) => [name, previous.name, previous.rule]),
    [
      [legacy.name, legacy.name, "item0.example.com"],
      ["", "", "item1.example.com"],
    ],
  );
  group.rules.reverse();
  const replacement = buildGroupUpdate(group, baseline);
  assert("rules" in replacement);
  assert.deepEqual(replacement.rules, [unnamed, legacy]);
  legacy.rule = "";
  const imported = buildGroupUpdate(group, undefined);
  assert("rules" in imported);
  assert.deepEqual(imported.rules, [unnamed, legacy]);
});

test("compact replies use only matching submitted rows and canonical group metadata", () => {
  const group = large();
  const base = "0000000000000001";
  const next = "0000000000000002";
  const baseline = structuredClone(group.rules);
  group.rules[49999].rule = "edited.example";
  group.rules.push({ ...group.rules[0], id: "99999999", rule: "" });
  const sent = prepareGroupSave(group, baseline, base);
  assert.equal(sent.removed, 1);
  assert.equal(sent.payload.rulesRevision, base);
  assert(!("rules" in sent.payload));
  const { rules: _, ...metadata } = group;
  const summary = { ...metadata, color: "#112233", rulesBase: base, rulesRevision: next };
  const { groups, revisions } = readGroups({ groups: [summary] }, [sent]);
  assert.equal(groups[0].color, "#112233");
  assert.equal(groups[0].rules.length, 50000);
  assert.equal(groups[0].rules[49999].rule, "edited.example");
  assert.equal(revisions.get(group.id), next);
  assert(!("rulesBase" in groups[0] || "rulesRevision" in groups[0]));
  assert.equal(baseline[49999].rule, "item49999.example.com");
  assert.throws(() => readGroups({ groups: [summary] }));
  assert.throws(() => readGroups({ groups: [] }, [sent]));
  for (const invalid of [
    { rulesBase: next },
    { rules: [] },
    { rulesBase: undefined },
    { rulesRevision: undefined },
    { id: "ffffffff" },
    { priority: 0 },
    { rulesRevision: "invalid" },
  ]) {
    assert.throws(() => readGroups({ groups: [{ ...summary, ...invalid }] }, [sent]));
  }
  assert.throws(() => readGroups({ groups: [summary] }, [prepareGroupSave(group)]));
  const full = { ...metadata, rules: [baseline[2]] };
  assert.deepEqual(readGroups({ groups: [full] }, [sent]).groups, [full]);
});

test("a pending save shares only unchanged baseline rows and stays isolated from the editor", () => {
  const group = large();
  group.rules.length = 3;
  const baseline = structuredClone(group.rules);
  group.rules[1].rule = "submitted.example";
  const patch = prepareGroupSave(group, baseline, "1234567812345678");
  assert.equal(patch.rules[0], baseline[0]);
  assert.notEqual(patch.rules[1], group.rules[1]);
  assert.equal(patch.rules[2], baseline[2]);
  assert("ruleChanges" in patch.payload);
  group.rules[0].rule = "local.example";
  group.rules[1].rule = "changed-again.example";
  group.name = "Another name";
  assert.equal(patch.rules[0].rule, "item0.example.com");
  assert.equal(patch.rules[1].rule, "submitted.example");
  assert.equal(patch.payload.ruleChanges[0].rule, "submitted.example");
  assert.equal(patch.payload.name, "group");
  group.rules.reverse();
  const full = prepareGroupSave(group, baseline);
  assert("rules" in full.payload && full.payload.rules);
  group.rules[0].rule = "pending.example";
  assert.equal(full.payload.rules[0].rule, "item2.example.com");
});
