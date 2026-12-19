import { sortPatterns, type SortDirection } from "../../shared/utils/rule-sorter";
import type { Rule } from "../types";

export type { SortDirection };
export type SortField = "pattern" | "address";

export function sortRules(
  rules: Rule[],
  field: SortField = "pattern",
  direction: SortDirection = "asc",
): Rule[] {
  if (field === "pattern") return sortPatterns(rules, direction);
  const sorted = [...rules].sort((a, b) => a.name.localeCompare(b.name));
  return direction === "desc" ? sorted.reverse() : sorted;
}
