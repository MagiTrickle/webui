<script module lang="ts">
  import type { SortDirection } from "../../utils/rule-sorter";

  export type RuleColumn = {
    label: string;
    direction?: SortDirection | null;
    onSort?: () => void;
  };
</script>

<script lang="ts">
  import { t } from "../../data/locale.svelte";

  import { SortAsc, SortDesc, SortNeutral } from "../ui/icons";

  type Props = {
    total: number;
    leading?: RuleColumn;
    kind: "group" | "subscription";
    sortDirection?: SortDirection | null;
    onSortPattern?: () => void;
  };

  let { total, leading, kind, sortDirection = null, onSortPattern }: Props = $props();
  const columnClass = $derived(`rules-header-column ${kind}-rules-header-column`);
</script>

{#snippet column({ label, direction, onSort }: RuleColumn)}
  {#if onSort}
    <button type="button" class={`${columnClass} clickable`} onclick={onSort}>
      {label}
      <span class="sort-icon" aria-hidden="true">
        {#if direction === "desc"}
          <SortAsc size={16} />
        {:else if direction === "asc"}
          <SortDesc size={16} />
        {:else}
          <SortNeutral size={16} />
        {/if}
      </span>
    </button>
  {:else}
    <div class={columnClass}>{label}</div>
  {/if}
{/snippet}
<div class={`rules-header ${kind}-rules-header`} class:with-grip={kind === "group"}>
  <div class={`${columnClass} total`}>#{total}</div>
  {#if leading}{@render column(leading)}{/if}
  {@render column({ label: t("Pattern"), direction: sortDirection, onSort: onSortPattern })}
  <div class={columnClass}>{t("Type")}</div>
  <div class={columnClass}>{t("Enabled")}</div>
</div>

<style>
  .rules-header {
    display: grid;
    grid-template-columns: var(--rules-grid-columns);
    gap: 0.5rem;
    align-items: center;
    font-size: 0.9rem;
    color: var(--text-2);
    padding: 0.6rem 0 0.2rem 0;
    border-bottom: 1px solid var(--bg-light-extra);
  }

  .rules-header.with-grip {
    grid-template-columns: var(--rules-grid-columns-with-grip);
  }

  .rules-header-column {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
  }

  .rules-header-column.total {
    padding-inline: 0.2rem;
    font-variant-numeric: tabular-nums;
  }

  .rules-header.with-grip .rules-header-column.total {
    padding-left: 1.1rem;
    padding-right: 0;
  }

  .clickable {
    background: transparent;
    border: none;
    border-radius: 0.35rem;
    color: inherit;
    font: inherit;
    min-height: 24px;
    padding: 0.1rem 0.4rem;
    width: 100%;
    cursor: pointer;
    user-select: none;
    transition: color 0.12s ease;
  }

  .clickable:hover {
    color: var(--text);
  }

  .clickable:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .sort-icon {
    margin-left: 0.4rem;
    display: inline-flex;
    align-items: center;
    color: var(--text-2);
  }

  @media (max-width: 700px) {
    .rules-header {
      display: none;
    }
  }
</style>
