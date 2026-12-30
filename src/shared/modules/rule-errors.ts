import { untrack } from "svelte";

import { isValidRule } from "../utils/rule-validators";

import "./rule-errors.css";

type Rule = { id: string; type: string; rule: string };
type RuleStore<R> = {
  tracker: { readonly rawData: readonly { id: string; rules: readonly R[] }[] };
  dataRevision: number;
  isRuleValid?: (panelId: string, rule: R) => boolean;
  focus: { open(panelId: string, ruleId: string, errorIndex: number): void };
};

export type InvalidRule = { ruleId: string; ruleType: string; rulePattern: string; index: number };

export type RuleErrors = {
  items: () => InvalidRule[];
  select: (item: InvalidRule) => void;
};

export function ruleErrors<R extends Rule>(
  store: RuleStore<R>,
  panelIndex: number,
  pattern?: (source: string, type: string) => string,
): RuleErrors {
  return {
    items() {
      const panel = store.tracker.rawData[panelIndex];
      void store.dataRevision;
      // The open menu follows revisions without subscribing to every field.
      return untrack(() => {
        const items: InvalidRule[] = [];
        panel.rules.forEach((rule, index) => {
          if (store.isRuleValid?.(panel.id, rule) ?? isValidRule(rule)) return;
          items.push({
            ruleId: rule.id,
            ruleType: rule.type,
            rulePattern: pattern ? pattern(rule.rule, rule.type) : rule.rule,
            index,
          });
        });
        return items;
      });
    },
    select({ ruleId, index }) {
      store.focus.open(store.tracker.rawData[panelIndex].id, ruleId, index);
    },
  };
}

export function focusRuleError(row: HTMLElement | undefined) {
  if (!row) return;
  const field = row.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!field) row.tabIndex = -1;
  focusValidationField(field ?? row);
}

function clearSaveHighlight(this: HTMLElement) {
  delete this.dataset.saveError;
  this.removeEventListener("blur", clearSaveHighlight);
  this.removeEventListener("input", clearSaveHighlight);
}

export function focusValidationField(field: HTMLElement | null | undefined) {
  if (!field) return;
  field.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  field.focus({ preventScroll: true });
  if (document.activeElement !== field) return;

  if (field.hasAttribute("data-save-error")) {
    // Clicking Save can leave the same field focused on touch devices.
    const pulse = field
      .getAnimations()
      .find(
        (animation) =>
          animation instanceof CSSAnimation && animation.animationName === "save-error-underline",
      );
    if (pulse) pulse.currentTime = 0;
  } else {
    field.dataset.saveError = "";
    field.addEventListener("blur", clearSaveHighlight);
    field.addEventListener("input", clearSaveHighlight);
  }
}
