export type ReplaceRules<R> = (target: R[], items: readonly R[]) => void;

// Spreading a large rule list into splice exceeds browser argument limits.
// Stores pass their tracker replacement so the whole edit is published once.
export function replacePlainRules<R>(target: R[], items: readonly R[]) {
  target.length = items.length;
  for (let index = 0; index < items.length; index++) target[index] = items[index];
}

export function restoreGroupRulesOrder<R extends { id: string }>(
  { rules }: { rules: R[] },
  ruleIds: readonly string[],
  replace: ReplaceRules<R> = replacePlainRules,
) {
  const positions = new Map<string, number>();
  for (let i = 0; i < rules.length; i++) positions.set(rules[i].id, i);

  // Track positions so even a legacy ID collision cannot duplicate or drop a row.
  const moved = new Uint8Array(rules.length);
  const ordered: R[] = [];
  for (const id of ruleIds) {
    const index = positions.get(id);
    if (index === undefined || moved[index]) continue;
    ordered.push(rules[index]);
    moved[index] = 1;
  }

  if (!ordered.length) return false;
  if (ordered.length < rules.length) {
    for (let i = 0; i < rules.length; i++) {
      if (!moved[i]) ordered.push(rules[i]);
    }
  }
  replace(rules, ordered);
  return true;
}
