<script lang="ts">
  import { t } from "../../data/locale.svelte";
  import ColumnHeader, { type HeaderColumn } from "./ColumnHeader.svelte";

  import type { SortDirection } from "../../utils/rule-sorter";

  type Props = {
    total: number;
    leading?: HeaderColumn;
    kind: "group" | "subscription";
    sortDirection?: SortDirection | null;
    onSortPattern?: () => void;
  };

  let { total, leading, kind, sortDirection = null, onSortPattern }: Props = $props();
  const columnClass = $derived(`rules-header-column ${kind}-rules-header-column`);
</script>

<div class={`rules-header ${kind}-rules-header`} class:with-grip={kind === "group"}>
  <ColumnHeader class={`${columnClass} total`} label={`#${total}`} />
  {#if leading}<ColumnHeader class={columnClass} {...leading} />{/if}
  <ColumnHeader
    class={columnClass}
    label={t("Pattern")}
    direction={sortDirection}
    onSort={onSortPattern}
  />
  <ColumnHeader class={columnClass} label={t("Type")} />
  <ColumnHeader class={columnClass} label={t("Enabled")} />
</div>

<style>
  .rules-header {
    display: grid;
    grid-template-columns: var(--rules-grid-columns);
    gap: 0.5rem;
    align-items: center;
    font-size: var(--text-small);
    border-bottom: 1px solid var(--bg-light-extra);
  }

  .rules-header.with-grip {
    grid-template-columns: var(--rules-grid-columns-with-grip);
  }

  .rules-header > :global(.total) {
    padding-inline: 0.2rem;
    font-variant-numeric: tabular-nums;
  }

  .rules-header.with-grip > :global(.total) {
    padding-left: 1.1rem;
    padding-right: 0;
  }

  @media (max-width: 700px) {
    .rules-header {
      display: none;
    }
  }
</style>
