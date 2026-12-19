<script lang="ts">
  import { setContext, tick, untrack, type Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import { SizeEstimate, type VirtualMeasurement } from "../../lib/virtual/size-estimate.svelte";
  import { RuleFocus } from "../../modules/rule-focus.svelte";
  import type { RuleFilter } from "../../modules/rule-search.svelte";
  import VirtualList from "../ui/VirtualList.svelte";

  type Props = {
    store: {
      data: readonly { id: string; rules: readonly unknown[] }[];
      open_state: Record<string, boolean>;
      search: RuleFilter;
      focus: RuleFocus;
    };
    active?: boolean;
    mobileRuleHeight?: number;
    kind: "group" | "subscription";
    children: Snippet<[number, number, boolean]>;
  };
  let { store, kind, active = true, mobileRuleHeight, children: renderPanel }: Props = $props();
  let list: VirtualList;
  const group = untrack(() => kind === "group");
  const panelSize = new SizeEstimate(
    group ? { desktop: 70, mobile: 110 } : { desktop: 100, mobile: 130 },
  );
  const ruleSize = new SizeEstimate({
    desktop: group ? 38 : 33,
    mobile: untrack(() => mobileRuleHeight) ?? (group ? 72 : 82),
  });
  setContext(SizeEstimate, ruleSize);
  setContext(
    RuleFocus,
    untrack(() => store.focus),
  );
  const focusId = $derived(store.focus.request?.panelId);
  const width = $derived(innerWidth.current ?? 1280);
  const visible = $derived.by(() => {
    if (!store.search.active) return;
    const indices: number[] = [];
    store.data.forEach((panel, i) => {
      if (store.search.rows.has(panel.id)) indices.push(i);
    });
    return indices;
  });
  const count = $derived(visible?.length ?? store.data.length);
  const originalIndex = (i: number) => visible?.[i] ?? i;
  function position(id: string) {
    const index = store.data.findIndex((panel) => panel.id === id);
    return visible ? visible.indexOf(index) : index;
  }
  function estimate(index: number) {
    const i = originalIndex(index);
    const panel = store.data[i];
    const rows = visible
      ? (store.search.rows.get(panel.id)?.length ?? panel.rules.length)
      : panel.rules.length;
    return (
      panelSize.forWidth(width) +
      (store.open_state[panel.id] && rows ? 28 + rows * ruleSize.forWidth(width) : 0)
    );
  }
  function measure(rows: readonly VirtualMeasurement[]) {
    panelSize.learn(
      width,
      rows.filter(({ index }) => {
        const panel = store.data[originalIndex(index)];
        return panel && !store.open_state[panel.id];
      }),
    );
  }
  export async function reveal(id: string) {
    await tick();
    await list?.scrollToIndex(position(id));
  }
  export function scrollToStart() {
    return list?.scrollToIndex(0, "start");
  }
</script>

<VirtualList
  bind:this={list}
  {count}
  {active}
  getKey={(index) => store.data[originalIndex(index)].id}
  estimateSize={estimate}
  revision={visible ?? store.data}
  pinnedIndex={focusId ? position(focusId) : undefined}
  onmeasure={measure}
>
  {#snippet children(index)}
    {@render renderPanel(originalIndex(index), index, index === count - 1)}
  {/snippet}
</VirtualList>
