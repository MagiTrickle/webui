import type { YieldToMain } from "../../../shared/modules/groups/bulk";
import { isEmptyRule } from "../../../shared/utils/rule-validators";
import { type Group, type Rule } from "../../types";
import { randomId } from "../../utils/defaults";
import { sortRules, type SortDirection } from "../../utils/rule-sorter";

export {
  cloneGroupsWithNewIds,
  prependRules,
  type YieldToMain,
} from "../../../shared/modules/groups/bulk";

export function cloneGroupWithNewIds(group: Group): Group {
  return {
    ...group,
    id: randomId(),
    rules: group.rules.map((rule) => ({
      ...rule,
      id: randomId(),
    })),
  };
}

export async function prependGroups(
  target: Group[],
  groups: Group[],
  yieldToMain?: YieldToMain,
  chunkSize = 25,
) {
  for (let end = groups.length; end > 0; end -= chunkSize) {
    const start = Math.max(0, end - chunkSize);
    const chunk = groups.slice(start, end);

    target.unshift(...chunk);

    if (yieldToMain && start > 0) {
      await yieldToMain();
    }
  }
}

export function sortGroupRules(group: Group, direction: SortDirection) {
  const sorted = sortRules(group.rules, direction);
  group.rules.splice(0, group.rules.length, ...sorted);
}

export function restoreGroupRulesOrder(group: Group, ruleIds: string[]) {
  const ruleMap = new Map(group.rules.map((rule) => [rule.id, rule]));
  const orderedRules = ruleIds
    .map((id) => ruleMap.get(id))
    .filter((rule): rule is Rule => Boolean(rule));

  if (!orderedRules.length) return false;

  const orderedRuleIds = new Set(orderedRules.map((rule) => rule.id));
  const remainingRules = group.rules.filter((rule) => !orderedRuleIds.has(rule.id));

  group.rules.splice(0, group.rules.length, ...orderedRules, ...remainingRules);
  return true;
}

export function stripEmptyRules(groups: Group[]): Group[] {
  return groups.map((group) => ({
    ...group,
    rules: group.rules.filter((rule) => !isEmptyRule(rule)),
  }));
}

function sameRule(a: Rule, b: Rule): boolean {
  return a.id === b.id && a.rule === b.rule && a.type === b.type && a.enable === b.enable;
}

/** True when saving (which strips empty rules) would change the last loaded/saved groups. */
export function hasEffectiveGroupChanges(current: Group[], saved: Group[]): boolean {
  if (current.length !== saved.length) return true;

  for (let i = 0; i < current.length; i++) {
    const a = current[i];
    const b = saved[i];
    if (
      a.id !== b.id ||
      a.name !== b.name ||
      a.color !== b.color ||
      a.interface !== b.interface ||
      a.enable !== b.enable ||
      a.priority !== b.priority
    ) {
      return true;
    }

    let ai = 0;
    for (let bi = 0; bi < b.rules.length; bi++) {
      while (ai < a.rules.length && isEmptyRule(a.rules[ai])) ai++;
      if (ai === a.rules.length || !sameRule(a.rules[ai], b.rules[bi])) return true;
      ai++;
    }
    while (ai < a.rules.length && isEmptyRule(a.rules[ai])) ai++;
    if (ai !== a.rules.length) return true;
  }

  return false;
}

export function toConfigPayload(groups: Group[]) {
  return { groups: stripEmptyRules(structuredClone(groups)) };
}
