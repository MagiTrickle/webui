import { SvelteSet } from "svelte/reactivity";

import { t } from "../../data/locale.svelte";

import { copyRulePatternsToClipboard } from "../../utils/copy-rule-patterns";

type Item = {
  id: string;
  interface: string;
  enable: boolean;
  rules: readonly { rule: string }[];
};

type Collection = {
  readonly data: readonly Item[];
  readonly searchActive: boolean;
  readonly visibilityMap: { has(index: number): boolean };
  markDataRevision(): void;
};

export class BulkSelection {
  readonly ids = new SvelteSet<string>();
  readonly items = $derived.by(() =>
    this.ids.size ? this.store.data.filter((item) => this.ids.has(item.id)) : [],
  );
  readonly enabled = $derived(
    this.items.every((item) => item.enable === this.items[0]?.enable)
      ? this.items[0]?.enable
      : undefined,
  );

  constructor(
    readonly store: Collection,
    private readonly removeAt: (index: number) => void | Promise<void>,
  ) {}

  toggle(id: string) {
    if (this.ids.has(id)) this.ids.delete(id);
    else this.ids.add(id);
  }

  selectAll() {
    this.ids.clear();
    this.store.data.forEach((item, index) => {
      if (!this.store.searchActive || this.store.visibilityMap.has(index)) this.ids.add(item.id);
    });
  }

  apply(change: { interface: string } | { enable: boolean }) {
    for (const item of this.items) Object.assign(item, change);
    this.store.markDataRevision();
  }

  copy() {
    return copyRulePatternsToClipboard(this.items.flatMap((item) => item.rules));
  }

  async deleteSelected() {
    if (!confirm(`${t("Delete selected items?")} (${this.items.length})`)) return;
    // An asynchronous delete may shift indices or leave a failed item in the store.
    const ids = this.items.map((item) => item.id);
    for (const id of ids) {
      const index = this.store.data.findIndex((item) => item.id === id);
      if (index < 0) continue;
      const pending = this.removeAt(index);
      if (pending) await pending;
    }
    const remaining = new Set(this.store.data.map((item) => item.id));
    for (const id of this.ids) if (!remaining.has(id)) this.ids.delete(id);
  }
}
