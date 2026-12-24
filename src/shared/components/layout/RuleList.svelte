<script lang="ts" generics="Rule extends { id: string }">
  import { getContext, onMount, tick, type Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import { SizeEstimate } from "../../lib/virtual/size-estimate.svelte";
  import { RuleFocus } from "../../modules/rule-focus.svelte";
  import VirtualList from "../ui/VirtualList.svelte";
  import type { HeaderColumn } from "./ColumnHeader.svelte";
  import RulesHeader from "./RulesHeader.svelte";

  import { focusRuleError } from "../../modules/rule-errors";
  import type { SortDirection } from "../../utils/rule-sorter";

  type Props = {
    panelId: string;
    active?: boolean;
    leading?: HeaderColumn;
    kind: "group" | "subscription";
    rules: Rule[];
    indices?: number[] | null;
    sortDirection?: SortDirection | null;
    onSortPattern?: () => void;
    children: Snippet<[Rule, number, number]>;
  };

  let {
    kind,
    panelId,
    rules,
    indices,
    active = true,
    leading,
    sortDirection,
    onSortPattern,
    children: row,
  }: Props = $props();
  let list = $state<VirtualList>();
  let root: HTMLDivElement;
  const size = getContext<SizeEstimate>(SizeEstimate);
  const width = $derived(innerWidth.current ?? 1280);
  const total = $derived(indices?.length ?? rules.length);
  const original = (index: number) => indices?.[index] ?? index;

  export function refresh() {
    list?.refresh();
  }

  async function reveal(id: string, sourceIndex?: number) {
    await tick();
    const source =
      sourceIndex !== undefined && rules[sourceIndex]?.id === id
        ? sourceIndex
        : rules.findIndex((rule) => rule.id === id);
    const index = indices ? indices.indexOf(source) : source;
    if (index < 0 || !list) return;
    await list.scrollToIndex(index, "center");
    return root?.querySelector<HTMLElement>(`[data-uuid="${CSS.escape(id)}"]`) ?? undefined;
  }
  const focus = getContext<RuleFocus>(RuleFocus);
  onMount(() => {
    const id = panelId;
    focus.lists.set(id, reveal);
    return () => {
      focus.lists.delete(id);
    };
  });
  $effect(() => {
    const target = focus.request;
    if (!active || target?.panelId !== panelId) return;
    void reveal(target.ruleId, target.errorIndex).then((row) => {
      if (target !== focus.request) return;
      focus.request = undefined;
      if (target.errorIndex !== undefined) focusRuleError(row);
    });
  });
</script>

{#if total > 0}
  <RulesHeader {total} {leading} {kind} {sortDirection} {onSortPattern} />
{/if}
<div class={kind + "-rules"} bind:this={root}>
  {#if total}
    <VirtualList
      bind:this={list}
      recycle
      {active}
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
