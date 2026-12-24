type Location = { panelId: string; ruleId: string; errorIndex?: number };
type Panels = {
  open_state: Record<string, boolean>;
  search: { reveal(panelId: string, ruleId: string, index?: number): void };
};

export class RuleFocus {
  request = $state.raw<Location>();
  highlighted = $state<string>();
  readonly lists = new Map<string, (ruleId: string) => Promise<HTMLElement | undefined>>();
  #timer?: number;
  #frame?: number;

  constructor(private readonly panels: Panels) {}

  // Keep the destination panel mounted until its inner list has scrolled.
  open(panelId: string, ruleId: string, errorIndex?: number) {
    this.panels.search.reveal(panelId, ruleId, errorIndex);
    this.panels.open_state[panelId] = true;
    this.request = { panelId, ruleId, errorIndex };
  }

  openHighlighted(panelId: string, ruleId: string) {
    this.open(panelId, ruleId);
    this.highlight(ruleId);
  }

  highlight(id: string, duration = 2200) {
    const restart = this.highlighted === id;
    this.clear();
    const show = () => {
      this.highlighted = id;
      if (typeof window !== "undefined") {
        this.#timer = window.setTimeout(() => this.clear(), duration);
      }
    };
    if (restart && typeof window !== "undefined") this.#frame = requestAnimationFrame(show);
    else show();
  }

  clear() {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    clearTimeout(this.#timer);
    this.highlighted = undefined;
    this.#timer = this.#frame = undefined;
  }
}
