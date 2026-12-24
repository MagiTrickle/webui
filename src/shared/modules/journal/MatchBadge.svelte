<script lang="ts">
  import { RSS } from "../../components/ui/icons";

  type Props = {
    name: string;
    color?: string;
    subscription?: boolean;
    struck?: boolean;
    onclick?: () => void;
    title?: string;
  };
  let { name, color, subscription, struck, onclick, title }: Props = $props();
</script>

{#snippet label()}
  {#if subscription}
    <RSS size={14} strokeWidth={3} />
  {:else}
    <span class="dot"></span>
  {/if}
  <span class="match-name">{name}</span>
{/snippet}

{#if onclick}
  <button
    type="button"
    class="match"
    class:struck
    style:--match-color={color ?? "var(--text-2)"}
    {onclick}
    {title}
  >
    {@render label()}
  </button>
{:else}
  <span class="match" style:--match-color={color ?? "var(--text-2)"} title={name}>
    {@render label()}
  </span>
{/if}

<style>
  .match-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .match {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    max-width: 100%;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid color-mix(in oklab, var(--match-color) 55%, transparent);
    background: color-mix(in oklab, var(--match-color) 12%, transparent);
    color: var(--text);
    font: 0.85rem var(--font);
    box-sizing: border-box;
  }

  button.match {
    cursor: pointer;
  }

  button.match:hover {
    background: color-mix(in oklab, var(--match-color) 25%, transparent);
  }

  .match.struck {
    opacity: 0.6;
  }

  .match.struck .match-name {
    text-decoration: line-through;
  }

  .dot {
    flex-shrink: 0;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    background: var(--match-color);
  }
</style>
