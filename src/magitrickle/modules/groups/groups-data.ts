import { replacePlainRules, type ReplaceRules } from "../../../shared/modules/groups/rule-order";
import { isEmptyRule } from "../../../shared/utils/rule-validators";
import { type Group, type Rule } from "../../types";
import { sortRules, type SortDirection } from "../../utils/rule-sorter";

export { restoreGroupRulesOrder } from "../../../shared/modules/groups/rule-order";

export function sortGroupRules(
  group: Group,
  direction: SortDirection,
  replace: ReplaceRules<Rule> = replacePlainRules,
) {
  replace(group.rules, sortRules(group.rules, direction));
}

export function stripEmptyRules(groups: readonly Group[]): Group[] {
  return groups.map((group) => ({
    ...group,
    rules: group.rules.filter((rule) => !isEmptyRule(rule)),
  }));
}

function sameRule(a: Rule, b: Rule): boolean {
  return a.id === b.id && a.rule === b.rule && a.type === b.type && a.enable === b.enable;
}

/** True when saving (which strips empty rules) would change the last loaded/saved groups. */
export function hasEffectiveGroupChanges(
  current: readonly Group[],
  saved: readonly Group[],
): boolean {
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

export function toConfigPayload(groups: readonly Group[]) {
  return { groups: stripEmptyRules(structuredClone(groups)) };
}
