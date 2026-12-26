import { DEFAULT_GROUP_PRIORITY, withPriorityDefault } from "../../../shared/utils/priority";
import type { Group, Rule } from "../../types";
import { isGroupMetadata } from "../../utils/applied-save";

export function isBlankGroupRule(rule: Rule) {
  // A named legacy row must be repaired or explicitly deleted.
  return !rule.rule.trim() && !rule.name?.trim();
}

export function countBlankGroupRules(groups: readonly Group[]) {
  let count = 0;
  for (const group of groups) {
    for (const rule of group.rules) {
      if (isBlankGroupRule(rule)) count++;
    }
  }
  return count;
}

export function groupForSave(group: Group): Group {
  return { ...group, rules: group.rules.filter((rule) => !isBlankGroupRule(rule)) };
}

export function prepareGroupSave(group: Group, baseline?: readonly Rule[], revision?: string) {
  const filtered = groupForSave(group);
  return {
    rules: filtered.rules,
    removed: group.rules.length - filtered.rules.length,
    payload: buildGroupUpdate(filtered, baseline, revision),
  };
}

function buildGroupUpdate(group: Group, baseline?: readonly Rule[], revision?: string) {
  const { rules, ...metadata } = group;
  if (
    !baseline ||
    baseline.length !== rules.length ||
    baseline.some((rule, index) => rule.id !== rules[index].id)
  ) {
    return { ...metadata, rules }; // New/imported/moved/removed rules: preserve full ordered replacement.
  }
  const ruleChanges = [];
  for (let i = 0; i < rules.length; i++) {
    const before = baseline[i],
      after = rules[i];
    if (
      (before.name ?? "") !== (after.name ?? "") ||
      before.type !== after.type ||
      before.rule !== after.rule ||
      before.enable !== after.enable
    ) {
      ruleChanges.push({
        ...after,
        // The C API compares both strings, including for unnamed rules.
        name: after.name ?? "",
        previous: {
          name: before.name ?? "",
          type: before.type,
          rule: before.rule,
          enable: before.enable,
        },
      });
    }
  }
  return { ...metadata, ruleChanges, ...(revision && { rulesRevision: revision }) };
}

export const compactGroups = { headers: { Prefer: "compact-rules" } };

type GroupReply = Omit<Group, "rules"> & {
  rules?: Rule[];
  rulesRevision?: string;
  rulesBase?: string;
};
export type GroupsReply = { groups: GroupReply[] };
export class GroupResponseError extends Error {}

/** Only the acknowledged revision of a compact edit can reuse submitted rows.
 * Full replies always win, including on older servers and concurrent changes. */
export function readGroups(
  reply: GroupsReply,
  sent?: readonly ReturnType<typeof prepareGroupSave>[],
) {
  const revisions = new Map<string, string>();
  if (!Array.isArray(reply?.groups) || (sent && reply.groups.length !== sent.length))
    throw new GroupResponseError();
  const groups = reply.groups.map((item, index) => {
    if (!item) throw new GroupResponseError();
    let { rules, rulesBase, rulesRevision, ...metadata } = item;
    if (rulesRevision !== undefined) {
      if (
        typeof rulesRevision !== "string" ||
        !/^[a-f0-9]{16}$/.test(rulesRevision) ||
        !isGroupMetadata(metadata) ||
        revisions.has(metadata.id)
      )
        throw new GroupResponseError();
      revisions.set(metadata.id, rulesRevision);
    }
    if (rulesBase !== undefined || !Array.isArray(rules)) {
      const update = sent?.[index].payload;
      if (
        !sent ||
        !update ||
        !rulesRevision ||
        !rulesBase ||
        rules !== undefined ||
        metadata.id !== update.id ||
        !("ruleChanges" in update) ||
        update.rulesRevision !== rulesBase
      )
        throw new GroupResponseError();
      rules = sent[index].rules;
    }
    return withPriorityDefault({ ...metadata, rules }, DEFAULT_GROUP_PRIORITY);
  });
  return { groups, revisions };
}

export function snapshotGroupRules(groups: readonly Group[]) {
  return new Map(groups.map((group) => [group.id, group.rules.map((rule) => ({ ...rule }))]));
}
