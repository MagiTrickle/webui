import type { YieldToMain } from "../../../shared/modules/groups/bulk";
import { type Group, type Rule } from "../../types";
import { sortRules, type SortDirection, type SortField } from "../../utils/rule-sorter";

export {
  cloneGroupsWithNewIds,
  prependRules,
  type YieldToMain,
} from "../../../shared/modules/groups/bulk";

export async function prependGroups(
  target: Group[],
  openState: Record<string, boolean>,
  groups: Group[],
  yieldToMain?: YieldToMain,
  chunkSize = 25,
) {
  for (let end = groups.length; end > 0; end -= chunkSize) {
    const start = Math.max(0, end - chunkSize);
    const chunk = groups.slice(start, end);

    target.unshift(...chunk);
    for (let i = 0; i < chunk.length; i++) {
      openState[chunk[i].id] = true;
    }

    if (yieldToMain && start > 0) {
      await yieldToMain();
    }
  }
}

type ReplaceRules = (target: Rule[], items: readonly Rule[]) => void;

const replacePlainRules: ReplaceRules = (target, items) => {
  target.length = items.length;
  for (let index = 0; index < items.length; index++) target[index] = items[index];
};

export function sortGroupRules(
  group: Group,
  field: SortField,
  direction: SortDirection,
  replace: ReplaceRules = replacePlainRules,
) {
  const sorted = sortRules(group.rules, field, direction);
  replace(group.rules, sorted);
}

export function restoreGroupRulesOrder(
  group: Group,
  ruleIds: string[],
  replace: ReplaceRules = replacePlainRules,
) {
  const ruleMap = new Map(group.rules.map((rule) => [rule.id, rule]));
  const orderedRules = ruleIds
    .map((id) => ruleMap.get(id))
    .filter((rule): rule is Rule => Boolean(rule));

  if (!orderedRules.length) return false;

  const orderedRuleIds = new Set(orderedRules.map((rule) => rule.id));
  const remainingRules = group.rules.filter((rule) => !orderedRuleIds.has(rule.id));

  replace(group.rules, orderedRules.concat(remainingRules));
  return true;
}

export function toConfigPayload(groups: Group[]) {
  return { groups: structuredClone(groups) };
}
