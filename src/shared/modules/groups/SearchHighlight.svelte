<script lang="ts">
  type Props = { value: string; query: string; heading?: boolean; inline?: boolean };
  let { value, query, heading = false, inline = false }: Props = $props();
  const parts = $derived.by(() => {
    const text = value.toLowerCase();
    const spans: string[] = [];
    let start = 0;
    for (let i = text.indexOf(query); query && i >= 0; i = text.indexOf(query, start)) {
      spans.push(value.slice(start, i), value.slice(i, i + query.length));
      start = i + query.length;
    }
    if (spans.length) return [...spans, value.slice(start)];
  });
</script>

{#if inline}
  {#if parts}
    {#each parts as part, i}
      {#if i % 2}<mark>{part}</mark>{:else}{part}{/if}
    {/each}
  {:else}
    {value}
  {/if}
{:else if parts}
  <span
    class="search-highlight-overlay"
    class:group-name-search-overlay={heading}
    aria-hidden="true"
  >
    {#each parts as part, i}
      {#if i % 2}<mark>{part}</mark>{:else}{part}{/if}
    {/each}
  </span>
{/if}

<style>
  .search-highlight-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: pre;
    color: var(--text);
    font: 1rem var(--font);
  }

  .group-name-search-overlay {
    transform: translateY(0.1rem);
    font: 600 1.3rem var(--font);
  }

  mark {
    background: color-mix(in oklab, var(--yellow) 34%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in oklab, var(--yellow) 62%, transparent),
      0 1px 0 color-mix(in oklab, var(--yellow) 30%, transparent);
    color: inherit;
    border-radius: 0.22rem;
  }

  :global(input:not(:focus)):has(+ .search-highlight-overlay) {
    color: transparent;
    -webkit-text-fill-color: transparent;
    caret-color: var(--text);
  }

  :global(input:focus) + .search-highlight-overlay {
    display: none;
  }
</style>
