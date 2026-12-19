<script lang="ts">
  import { setContext, tick, untrack, type Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import VirtualList from "../../../shared/components/ui/VirtualList.svelte";
  import {
    SizeEstimate,
    type VirtualMeasurement,
  } from "../../../shared/lib/virtual/size-estimate.svelte";
  import type { GroupsStore } from "../../modules/groups/groups.svelte";
  import type { SubscriptionsStore } from "../../modules/subscriptions/subscriptions.svelte";

  type Props = {
    store: GroupsStore | SubscriptionsStore;
    kind: "group" | "subscription";
    focusId?: string;
    children: Snippet<[number]>;
  };
  let { store, kind, focusId, children: renderPanel }: Props = $props();
  let list: VirtualList;
  const group = untrack(() => kind === "group");
  const panelSize = new SizeEstimate(
    group ? { desktop: 70, mobile: 110 } : { desktop: 100, mobile: 130 },
  );
  const ruleSize = new SizeEstimate(
    group ? { desktop: 38, mobile: 88 } : { desktop: 33, mobile: 82 },
  );
  setContext(SizeEstimate, ruleSize);
  const width = $derived(innerWidth.current ?? 1280);
  const visible = $derived(
    store.searchActive ? [...store.visibilityMap.keys()].filter((i) => store.data[i]) : undefined,
  );
  const originalIndex = (i: number) => visible?.[i] ?? i;
  function position(id: string) {
    const index = store.data.findIndex((panel) => panel.id === id);
    return visible ? visible.indexOf(index) : index;
  }
  function estimate(index: number) {
    const i = originalIndex(index);
    const panel = store.data[i];
    const rows = visible
      ? (store.visibilityMap.get(i)?.length ?? panel.rules.length)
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
    await list.scrollToIndex(position(id));
  }
</script>

<VirtualList
  bind:this={list}
  count={visible?.length ?? store.data.length}
  getKey={(index) => store.data[originalIndex(index)].id}
  estimateSize={estimate}
  revision={visible ?? store.data}
  pinnedIndex={focusId ? position(focusId) : undefined}
  onmeasure={measure}
>
  {#snippet children(index)}
    {@render renderPanel(originalIndex(index))}
  {/snippet}
</VirtualList>
