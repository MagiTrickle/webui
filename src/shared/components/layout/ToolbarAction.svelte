<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = {
    children: Snippet;
    hidden: boolean;
    concealed: boolean;
    resetting: boolean;
  };

  let { children, hidden, concealed, resetting }: Props = $props();
</script>

<div class="toolbar-action" class:concealed class:resetting inert={hidden} aria-hidden={hidden}>
  {@render children()}
</div>

<style>
  .toolbar-action {
    display: flex;
    transition:
      opacity 220ms cubic-bezier(0.4, 0, 0.2, 1),
      visibility 0s;
  }

  .toolbar-action :global(svg) {
    transition: transform 300ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .concealed {
    visibility: hidden;
    opacity: 0;
    transition-delay: 0s, 220ms;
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
