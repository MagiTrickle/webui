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
  const { rules: draft, ...metadata } = group;
  const rules: Rule[] = [];
  const ruleChanges = [];
  let sameOrder = !!baseline;
  for (const row of draft) {
    if (isBlankGroupRule(row)) continue;
    const before = baseline?.[rules.length];
    if (!before || row.id !== before.id) sameOrder = false;
    // The baseline is detached from the editor. Keep unchanged rows by reference
    // and freeze only changed values for the duration of the request.
    if (
      sameOrder &&
      before &&
      (before.name ?? "") === (row.name ?? "") &&
      before.type === row.type &&
      before.rule === row.rule &&
      before.enable === row.enable
    ) {
      rules.push(before);
      continue;
    }
    rules.push({ ...row });
    if (sameOrder && before) {
      ruleChanges.push({
        ...row,
        name: row.name ?? "",
        previous: {
          name: before.name ?? "",
          type: before.type,
          rule: before.rule,
          enable: before.enable,
        },
      });
    }
  }
  // New, removed and reordered rules still need a full ordered replacement.
  const payload =
    sameOrder && baseline?.length === rules.length
      ? { ...metadata, ruleChanges, ...(revision && { rulesRevision: revision }) }
      : { ...metadata, rules };
  return { rules, removed: draft.length - rules.length, payload };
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

/** Inputs must be private responses or detached import snapshots. */
export function indexGroupRules(groups: readonly Group[]) {
  return new Map(groups.map((group) => [group.id, group.rules]));
}
