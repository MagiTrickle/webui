<script lang="ts">
  import { Collapsible } from "bits-ui";
  import { getContext, tick, type Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import VirtualList from "../../../shared/components/ui/VirtualList.svelte";
  import { SizeEstimate } from "../../../shared/lib/virtual/size-estimate.svelte";
  import RulesHeader from "./RulesHeader.svelte";

  import type { Rule } from "../../types";
  import type { SortDirection } from "../../utils/rule-sorter";

  type Props = {
    kind: "group" | "subscription";
    rules: Rule[];
    indices?: number[] | null;
    sortDirection?: SortDirection | null;
    onSortPattern?: () => void;
    children: Snippet<[Rule, number, number]>;
  };

  let { kind, rules, indices, sortDirection, onSortPattern, children: row }: Props = $props();
  let list = $state<VirtualList>();
  const size = getContext<SizeEstimate>(SizeEstimate);
  const width = $derived(innerWidth.current ?? 1280);
  const total = $derived(indices?.length ?? rules.length);
  const original = (index: number) => indices?.[index] ?? index;

  export async function reveal(id: string) {
    await tick();
    const index = indices
      ? indices.findIndex((i) => rules[i]?.id === id)
      : rules.findIndex((rule) => rule.id === id);
    if (index >= 0) await list?.scrollToIndex(index, "center");
  }
</script>

<Collapsible.Content>
  {#snippet child({ props, open })}
    {#if open}
      <div {...props}>
        {#if total > 0}
          <RulesHeader
            {total}
            hasGrip={kind === "group"}
            {sortDirection}
            {onSortPattern}
            class={kind + "-rules-header"}
            columnClass={kind + "-rules-header-column"}
          />
        {/if}
        <div class={kind + "-rules"}>
          {#if total}
            <VirtualList
              bind:this={list}
              recycle
              count={total}
              getKey={(i) => rules[original(i)].id}
              estimateSize={size.forWidth(width)}
              measurementKey={rules}
              onmeasure={(items) => size.learn(width, items)}
              revision={indices ?? rules}
            >
              {#snippet children(index)}
                {@const source = original(index)}
                {@render row(rules[source], source, index)}
              {/snippet}
            </VirtualList>
          {/if}
        </div>
      </div>
    {:else}
      <div id={typeof props.id === "string" ? props.id : undefined} hidden></div>
    {/if}
  {/snippet}
</Collapsible.Content>
