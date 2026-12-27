import type { ChangeTracker } from "../../utils/change-tracker.svelte";

import { CooperativeBudget } from "../../utils/cooperative-budget";
import { createIdAllocator } from "../../utils/id";

type Panel = { id: string; rules: { id: string }[] };

// Scan read-only backing data to avoid creating proxies for offscreen rules.
export async function reservePanelIds<P extends Panel>(
  tracker: ChangeTracker<P[]>,
  budget: CooperativeBudget,
) {
  const reserved = new Set<string>();
  for (const panel of tracker.rawData) {
    reserved.add(panel.id);
    for (const rule of panel.rules) {
      reserved.add(rule.id);
      const pause = budget.checkpoint();
      if (pause) await pause;
    }
    const pause = budget.checkpoint();
    if (pause) await pause;
  }
  // A removed rule still has an identity in the saved order. Reusing that
  // ID would make deleting it and importing a different rule look unchanged.
  return createIdAllocator({ reserved, isSaved: (id) => tracker.hasOriginalId(id) });
}

export async function cloneGroupsWithNewIds<Group extends Panel>(
  groups: readonly Group[],
  tracker: ChangeTracker<Group[]>,
) {
  const budget = new CooperativeBudget();
  try {
    const allocate = await reservePanelIds(tracker, budget);
    const cloned: Group[] = [];
    for (const source of groups) {
      const rules = [];
      for (const rule of source.rules) {
        rules.push({ ...rule, id: allocate() });
        const pause = budget.checkpoint();
        if (pause) await pause;
      }
      cloned.push({ ...source, id: allocate(), rules });
      const pause = budget.checkpoint();
      if (pause) await pause;
    }
    return cloned;
  } finally {
    budget.close();
  }
}

export async function prepareRuleImport<
  Rule extends { id: string },
  Group extends { id: string; rules: Rule[] },
>(
  tracker: ChangeTracker<Group[]>,
  target: Rule[],
  rules: readonly Rule[],
  options: { signal?: AbortSignal },
) {
  const revision = tracker.revision;
  const budget = new CooperativeBudget(4, options.signal);
  const incoming: Rule[] = [];
  try {
    const allocate = await reservePanelIds(tracker, budget);
    for (const rule of rules) {
      const id = allocate(rule.id);
      incoming.push(id === rule.id ? rule : { ...rule, id });
      const pause = budget.checkpoint();
      if (pause) await pause;
    }
  } finally {
    budget.close();
  }
  if (tracker.revision !== revision) throw new Error("Configuration changed while importing rules");
  return tracker.prepareArrayImport(target, incoming, options);
}
