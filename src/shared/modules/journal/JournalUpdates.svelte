<script lang="ts">
  import Button from "../../components/ui/Button.svelte";
  import { t } from "../../data/locale.svelte";

  import { MoveUp } from "../../components/ui/icons";

  type Props = { count: number; paused: boolean; floating: boolean; onshow: () => void };
  let { count, paused, floating, onshow }: Props = $props();
  const label = $derived(paused ? t("Resume") : t("Show new"));
</script>

<div class="journal-updates" class:floating>
  <Button small type="button" class="pending" aria-label={`${label}: ${count}`} onclick={onshow}>
    <MoveUp size={18} aria-hidden="true" />
    <span>{label}</span>
    <span class="count" aria-hidden="true">{count}</span>
  </Button>
</div>

<style>
  /* Overlay the list: an arriving batch must not move the row being read. */
  .journal-updates {
    position: sticky;
    top: var(--sticky-offset, 0px);
    z-index: 3;
    display: flex;
    justify-content: center;
  }
  .floating {
    height: 0;
  }
  .journal-updates :global(button.pending) {
    flex: 0 1 auto;
    align-self: flex-start;
    gap: var(--space-2);
    max-width: calc(100% - var(--space-4));
    min-height: 2.5rem;
    margin-block: var(--space-2);
    padding: var(--space-1) var(--space-3);
    border-color: color-mix(in oklab, var(--accent) 50%, var(--bg-light-extra));
    background: var(--bg-dark);
    color: var(--text);
    font-size: var(--text-small);
    box-shadow: var(--shadow-popover);
  }
  .floating :global(button.pending) {
    margin-top: 2.75rem;
  }
  .journal-updates :global(button.pending:hover) {
    border-color: var(--accent);
    background: var(--bg-medium);
  }
  .journal-updates :global(svg) {
    flex-shrink: 0;
    color: var(--accent);
  }
  .count {
    min-width: 1.5rem;
    padding: 0.1rem var(--space-1);
    border-radius: var(--space-1);
    background: color-mix(in oklab, var(--accent) 15%, transparent);
    color: var(--accent);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
</style>
