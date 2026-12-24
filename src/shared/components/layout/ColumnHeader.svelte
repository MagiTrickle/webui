<script module lang="ts">
  import type { SortDirection } from "../../utils/rule-sorter";

  export type HeaderColumn = {
    label: string;
    direction?: SortDirection | null;
    onSort?: () => void;
  };
</script>

<script lang="ts">
  import { SortAsc, SortCountAsc, SortCountDesc, SortDesc, SortNeutral } from "../ui/icons";

  type Props = HeaderColumn & {
    class?: string;
    title?: string;
    ariaLabel?: string;
    numeric?: boolean;
  };

  let {
    label,
    direction,
    onSort,
    class: className,
    title,
    ariaLabel,
    numeric = false,
  }: Props = $props();
</script>

{#if onSort}
  <button
    type="button"
    class={["column-header", className, "clickable"]}
    aria-label={ariaLabel}
    {title}
    onclick={onSort}
  >
    {label}
    <span class="sort-icon" aria-hidden="true">
      {#if !direction}
        <SortNeutral size={16} />
      {:else if numeric}
        {#if direction === "asc"}<SortCountAsc size={16} />{:else}<SortCountDesc size={16} />{/if}
      {:else if direction === "desc"}
        <SortAsc size={16} />
      {:else}
        <SortDesc size={16} />
      {/if}
    </span>
  </button>
{:else}
  <div class={["column-header", className]}>{label}</div>
{/if}

<style>
  .column-header {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    min-width: 0;
    margin-block: 0.6rem 0.2rem;
    color: var(--text-2);
    font-size: var(--text-small);
    line-height: normal;
  }

  .clickable {
    background: transparent;
    border: none;
    border-radius: 0.35rem;
    font-family: inherit;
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
</style>
