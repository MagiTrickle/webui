<script lang="ts">
  import Tooltip from "./Tooltip.svelte";

  import { TriangleAlert } from "./icons";

  type Props = {
    tooltip?: string;
    variant?: "error" | "warning";
    reserveSpace?: boolean;
    class?: string;
  };

  let {
    tooltip = "",
    variant = "error",
    reserveSpace = false,
    class: className = "",
  }: Props = $props();
</script>

{#snippet indicator()}
  {#if tooltip}
    <Tooltip value={tooltip}>
      <span class={["alert-indicator", variant, className]}>
        <TriangleAlert size={18} />
      </span>
    </Tooltip>
  {/if}
{/snippet}

{#if reserveSpace}
  <div class="alert-indicator-slot" class:is-empty={!tooltip}>
    {@render indicator()}
  </div>
{:else}
  {@render indicator()}
{/if}

<style>
  .alert-indicator-slot {
    flex: 0 0 1.9rem;
    width: 1.9rem;
    height: 1.5rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .alert-indicator-slot.is-empty {
    pointer-events: none;
  }

  .alert-indicator-slot .alert-indicator {
    cursor: help;
  }

  .alert-indicator {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    cursor: pointer;
  }

  .alert-indicator.error {
    color: var(--red);
  }

  .alert-indicator.warning {
    color: var(--yellow);
  }
</style>
