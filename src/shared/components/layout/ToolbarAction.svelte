<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = {
    children: Snippet;
    hidden: boolean;
    collapse?: boolean;
    concealed: boolean;
    resetting: boolean;
  };

  let { children, hidden, collapse = false, concealed, resetting }: Props = $props();
</script>

<div
  class="toolbar-action"
  class:collapse
  class:concealed
  class:resetting
  inert={hidden}
  aria-hidden={hidden}
>
  {@render children()}
</div>

<style>
  .toolbar-action {
    display: flex;
    transition:
      opacity 220ms cubic-bezier(0.4, 0, 0.2, 1),
      visibility 0s,
      width 220ms cubic-bezier(0.2, 0, 0.2, 1),
      margin-left 220ms cubic-bezier(0.2, 0, 0.2, 1);
  }

  .collapse {
    width: var(--control-height);
    overflow: clip;
    overflow-clip-margin: 4px;
  }
  .collapse.concealed {
    width: 0;
    margin-left: calc(-1 * var(--space-2));
  }
  .collapse :global(button) {
    flex-shrink: 0;
  }

  .toolbar-action :global(svg) {
    transition: transform 300ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .concealed {
    visibility: hidden;
    opacity: 0;
    transition-delay: 0s, 220ms, 0s, 0s;
  }

  .concealed :global(svg) {
    transform: scale(0.5);
  }

  .resetting,
  .resetting :global(svg) {
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .toolbar-action,
    .toolbar-action :global(svg) {
      transition: none;
    }
  }
</style>
