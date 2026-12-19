import type { RuleFocus } from "../rule-focus.svelte";

import { CooperativeBudget } from "../../utils/cooperative-budget";
import { DuplicateIndex, indexDuplicates, type Group, type Key, type Rule } from "./duplicates";

export class GroupDuplicates<R extends Rule> {
  index = $state.raw(new DuplicateIndex());
  #timer?: number;
  #generation = 0;

  constructor(
    private readonly groups: () => readonly Group<R>[],
    private readonly focus: RuleFocus,
    private readonly key?: Key<R>,
  ) {}

  select(groupId: string, ruleId: string) {
    if (!this.index.ruleIds.has(ruleId)) return;
    this.focus.highlight(ruleId);
    this.focus.open(groupId, ruleId);
  }

  cancel() {
    this.#generation++;
    clearTimeout(this.#timer);
  }

  apply(index: DuplicateIndex) {
    this.cancel();
    this.index = index;
    if (this.focus.highlighted && !index.ruleIds.has(this.focus.highlighted)) this.focus.clear();
  }

  refresh() {
    const work = indexDuplicates(this.groups(), this.key);
    let result = work.next();
    while (!result.done) result = work.next();
    this.apply(result.value);
  }

  schedule() {
    if (typeof window === "undefined") return this.refresh();
    this.cancel();
    this.#timer = window.setTimeout(() => void this.#rebuild(this.#generation), 120);
  }

  async #rebuild(generation: number) {
    const budget = new CooperativeBudget();
    try {
      const work = indexDuplicates(this.groups(), this.key);
      let result = work.next();
      while (!result.done) {
        const pause = budget.checkpoint(true);
        if (pause) {
          await pause;
          if (generation !== this.#generation) return;
        }
        result = work.next();
      }
      this.apply(result.value);
    } finally {
      budget.close();
    }
  }
}
