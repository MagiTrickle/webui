import { CooperativeBudget } from "../utils/cooperative-budget";

type Rule = { id: string; rule: string };
type Panel<R> = { id: string; name: string; url?: string; rules: readonly R[] };
type IndexedRule = { id: string; text: string };
type Index = { id: string; text: string; rules: IndexedRule[] }[];

export type RuleFilter = {
  active: boolean;
  rows: ReadonlyMap<string, number[] | null>;
};

/** A null row list means the whole panel matches. All indices refer to the source order. */
export class RuleSearch<R extends Rule> {
  value = $state("");
  query = $derived(this.value.trim().toLowerCase());
  active = $derived(!!this.query);
  pending = $state(false);
  rows = $state.raw(new Map<string, number[] | null>());
  empty = $derived(this.active && !this.pending && !this.rows.size);
  #matches = $state.raw(new Set<string>());
  #pinned = new Map<string, Set<string> | null>();
  #query = "";
  #index?: Index;
  #revision = -1;
  #source?: readonly Panel<R>[];

  constructor(
    private readonly panels: () => readonly Panel<R>[],
    private readonly pattern: (rule: R) => string = (rule) => rule.rule,
  ) {}

  indices(panel: Panel<R>) {
    if (!this.active) return;
    const rows = this.rows.get(panel.id);
    // A sync or cross-panel move can shorten a list before the next search completes.
    if (rows?.length && rows[rows.length - 1] >= panel.rules.length) {
      return rows.filter((i) => i < panel.rules.length);
    }
    return rows;
  }

  highlight(id: string) {
    return this.#matches.has(id) ? this.query : undefined;
  }

  // Called by the store's effect. Cancel stale work on edits, query changes and unmount.
  update(revision: number) {
    const query = this.query;
    if (!query && !this.#query) return;
    if (this.#query !== query) {
      this.#query = query;
      this.#pinned.clear();
    }
    if (!query) {
      this.#index = this.#source = undefined;
      this.rows = new Map();
      this.#matches = new Set();
      this.pending = false;
      return;
    }

    const panels = this.panels();
    const count = panels.length;
    this.pending = true;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (revision !== this.#revision || panels !== this.#source || this.#index?.length !== count) {
        const index: Index = [];
        const budget = new CooperativeBudget();
        try {
          for (const panel of panels) {
            const rules: IndexedRule[] = [];
            for (const rule of panel.rules) {
              rules.push({ id: rule.id, text: this.pattern(rule).toLowerCase() });
              const pause = budget.checkpoint();
              if (pause) {
                await pause;
                if (cancelled) return;
              }
            }
            index.push({
              id: panel.id,
              text: `${panel.name}\n${panel.url ?? ""}`.toLowerCase(),
              rules,
            });
          }
        } finally {
          budget.close();
        }
        this.#index = index;
        this.#revision = revision;
        this.#source = panels;
      }
      this.#filter(this.#index, query);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }

  #filter(index: Index, query: string) {
    const rows = new Map<string, number[] | null>();
    const hits = new Set<string>();
    index.forEach((panel) => {
      const pinned = this.#pinned.get(panel.id);
      const match = panel.text.includes(query);
      if (match) hits.add(panel.id);
      if (match || pinned === null) {
        rows.set(panel.id, null);
        return;
      }
      const selected: number[] = [];
      panel.rules.forEach((rule, r) => {
        const match = rule.text.includes(query);
        if (match) hits.add(rule.id);
        if (match || pinned?.has(rule.id)) selected.push(r);
      });
      if (selected.length) rows.set(panel.id, selected);
    });
    this.#matches = hits;
    this.rows = rows;
    this.pending = false;
  }

  // Reveal immediately, even while a new search index is still being built.
  reveal(panelId: string, ruleId?: string, sourceIndex?: number) {
    if (!this.active) return;
    let selected: number[] | null = null;
    if (!ruleId) {
      this.#pinned.set(panelId, null);
    } else {
      const pinned = this.#pinned.get(panelId);
      if (pinned === null) return;
      this.#pinned.set(panelId, (pinned ?? new Set()).add(ruleId));
      const current = this.rows.get(panelId);
      if (current === null) return;
      const rules = this.panels().find((panel) => panel.id === panelId)?.rules;
      if (!rules) return;
      const r =
        sourceIndex !== undefined && rules[sourceIndex]?.id === ruleId
          ? sourceIndex
          : rules.findIndex((rule) => rule.id === ruleId);
      if (r < 0 || current?.includes(r)) return;
      selected = [...(current ?? []), r].sort((a, b) => a - b);
    }
    this.rows = new Map(this.rows).set(panelId, selected);
  }

  // A bulk import changes the revision once. Let that search publish all new panels together.
  pinPanels(panels: readonly { id: string }[]) {
    if (this.active) for (const panel of panels) this.#pinned.set(panel.id, null);
  }

  removePanel(id: string) {
    this.#pinned.delete(id);
  }

  moveRule(from: string, to: string, ruleId: string) {
    if (from !== to && this.#pinned.get(from)?.delete(ruleId)) this.reveal(to, ruleId);
  }

  removeRule(panelId: string, ruleId: string, index: number) {
    this.#pinned.get(panelId)?.delete(ruleId);
    const current = this.rows.get(panelId);
    if (!current) return;
    const rows = new Map(this.rows);
    const next = current.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i));
    if (next.length) rows.set(panelId, next);
    else rows.delete(panelId);
    this.rows = rows;
  }
}
