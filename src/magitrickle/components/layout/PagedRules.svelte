<script module lang="ts">
  import type { Rule } from "../../types";

  const PAGE_SIZE = 50;

  export function pageForRule(rules: Rule[], indices: number[] | null | undefined, id: string) {
    const index = indices
      ? indices.findIndex((i) => rules[i]?.id === id)
      : rules.findIndex((rule) => rule.id === id);
    return index >= 0 ? Math.floor(index / PAGE_SIZE) + 1 : undefined;
  }
</script>

<script lang="ts">
  import { Collapsible } from "bits-ui";
  import type { Snippet } from "svelte";
  import { slide } from "svelte/transition";

  import Pagination from "../../../shared/components/Pagination.svelte";
  import RulesHeader from "./RulesHeader.svelte";

  import type { SortDirection } from "../../utils/rule-sorter";

  type Props = {
    kind: "group" | "subscription";
    rules: Rule[];
    indices?: number[] | null;
    searchActive: boolean;
    currentPage: number;
    sortDirection?: SortDirection | null;
    onSortPattern?: () => void;
    children: Snippet<[Rule, number, number]>;
  };

  let {
    kind,
    rules,
    indices,
    searchActive,
    currentPage = $bindable(),
    sortDirection,
    onSortPattern,
    children,
  }: Props = $props();
  const total = $derived(indices?.length ?? rules.length);

  $effect(() => {
    if (searchActive && indices) currentPage = 1;
  });
  $effect(() => {
    if (currentPage > Math.ceil(total / PAGE_SIZE)) currentPage = 1;
  });

  const rows = $derived.by(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    const end = Math.min(start + PAGE_SIZE, total);
    const page = [];
    for (let i = start; i < end; i++) {
      const index = indices?.[i] ?? i;
      if (rules[index]) page.push({ rule: rules[index], index });
    }
    return page;
  });

  function slideParams() {
    return searchActive || window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? { duration: 0 }
      : {};
  }
</script>

<Collapsible.Content forceMount>
  {#snippet child({ props, open })}
    {#if open}
      <div {...props} transition:slide={slideParams()}>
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
          {#each rows as { rule, index }, i (rule.id)}
            {@render children(rule, index, i)}
          {/each}
        </div>
        {#if total > PAGE_SIZE}
          <Pagination totalItems={total} pageSize={PAGE_SIZE} bind:currentPage />
        {/if}
      </div>
    {/if}
  {/snippet}
</Collapsible.Content>
