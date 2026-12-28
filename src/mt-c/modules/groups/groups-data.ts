import { replacePlainRules, type ReplaceRules } from "../../../shared/modules/groups/rule-order";
import { type Group, type Rule } from "../../types";
import { type SortDirection, type SortField, sortRules } from "../../utils/rule-sorter";

export { restoreGroupRulesOrder } from "../../../shared/modules/groups/rule-order";

export function sortGroupRules(
  group: Group,
  field: SortField,
  direction: SortDirection,
  replace: ReplaceRules<Rule> = replacePlainRules,
) {
  replace(group.rules, sortRules(group.rules, field, direction));
}

export function toConfigPayload(groups: readonly Group[]) {
  return { groups: structuredClone(groups) };
}
