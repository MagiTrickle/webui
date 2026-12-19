import type { GroupsStore } from "../groups/groups.svelte";
import type { SubscriptionsStore } from "../subscriptions/subscriptions.svelte";

import { focusRuleError, focusValidationField } from "../../../shared/modules/rule-errors";

export type SaveValidationTarget =
  | { panelId: string; field: "name" | "url" | "priority" }
  | { panelId: string; field: "rule"; ruleId: string };

export function nextSaveValidationTarget(
  targets: Iterable<SaveValidationTarget>,
  previous?: SaveValidationTarget,
) {
  let first: SaveValidationTarget | undefined;
  for (const target of targets) {
    first ??= target;
    if (!previous) return target;
    if (
      target.panelId === previous.panelId &&
      target.field === previous.field &&
      (target.field !== "rule" || (previous.field === "rule" && target.ruleId === previous.ruleId))
    ) {
      previous = undefined;
    }
  }
  return first;
}

const fields = {
  name: ".group-name, .subscription-name",
  priority: ".priority-trigger",
  url: ".subscription-url-input",
};

export function saveValidation(
  store: GroupsStore | SubscriptionsStore,
  reveal: (panelId: string) => Promise<void>,
  root: () => HTMLElement | undefined,
) {
  let previous: SaveValidationTarget | undefined;
  let busy = false;
  return {
    reset() {
      previous = undefined;
    },
    async showNext() {
      if (busy || !root()) return;
      const target = nextSaveValidationTarget(store.saveValidationTargets(), previous);
      if (!target) return;
      const { panelId, field } = target;
      busy = true;
      try {
        store.search.reveal(panelId, field === "rule" ? target.ruleId : undefined);
        if (field === "rule") store.open_state[panelId] = true;
        await reveal(panelId);
        if (!root()) return;
        if (field === "rule") {
          const row = await store.focus.lists.get(panelId)?.(target.ruleId);
          if (root()) focusRuleError(row);
        } else {
          const panel = root()?.querySelector(
            `:is(.group, .subscription-panel)[data-uuid="${CSS.escape(panelId)}"]`,
          );
          focusValidationField(panel?.querySelector<HTMLElement>(fields[field]));
        }
        previous = target;
      } finally {
        busy = false;
      }
    },
  };
}
