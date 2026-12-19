<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";

  import Tooltip from "./Tooltip.svelte";

  type Props = Omit<HTMLButtonAttributes, "onclick"> & {
    tooltip?: string;
    checked: boolean;
    onCheckedChange?: (value: boolean) => void;
  };

  let { checked = $bindable(false), onCheckedChange, tooltip, ...rest }: Props = $props();
  const state = $derived(checked ? "checked" : "unchecked");
</script>

{#snippet control()}
  <button
    aria-label={tooltip}
    {...rest}
    type="button"
    role="switch"
    aria-checked={checked}
    data-switch-root=""
    data-state={state}
    onclick={() => {
      checked = !checked;
      onCheckedChange?.(checked);
    }}
  >
    <span data-switch-thumb="" data-state={state}></span>
  </button>
{/snippet}

{#if tooltip}
  <Tooltip value={tooltip}>{@render control()}</Tooltip>
{:else}
  {@render control()}
{/if}

<style>
  :global {
    [data-switch-root] {
      & {
        position: relative;
        height: 18px;
        min-height: 18px;
        width: 32px;
        flex-shrink: 0;
        cursor: pointer;
        align-items: center;
        border-radius: 9999px;
        padding-left: 2px;
        padding-right: 2px;
        transition: background-color 0.2s ease;
        border: none;
      }

      /* Expand vertical hit target to 24px (WCAG 2.5.8) without altering visual height. */
      &::after {
        content: "";
        position: absolute;
        inset: -3px 0;
      }

      &:disabled {
        cursor: not-allowed;
        opacity: 0.5;
      }

      &:hover {
        outline: 1px solid var(--bg-light-extra);
      }

      &:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      &[data-state="checked"] {
        background-color: var(--accent);
      }

      &[data-state="unchecked"] {
        background-color: var(--bg-light-extra);
      }
    }

    [data-switch-thumb] {
      & {
        pointer-events: none;
        display: block;
        width: 14px;
        height: 14px;
        flex-shrink: 0;
        border-radius: 9999px;
        background-color: var(--text);
        transition: transform 0.2s ease;
      }

      &[data-state="checked"] {
        transform: translateX(14px);
        background-color: var(--bg-medium);
      }

      &[data-state="unchecked"] {
        transform: translateX(0);
      }
    }
  }
</style>
