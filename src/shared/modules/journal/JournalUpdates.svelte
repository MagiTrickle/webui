<script lang="ts">
  import Button from "../../components/ui/Button.svelte";
  import Tooltip from "../../components/ui/Tooltip.svelte";
  import { t } from "../../data/locale.svelte";

  import { MoveUp } from "../../components/ui/icons";

  type Props = { count: number; paused: boolean; compact?: boolean; onshow: () => void };
  let { count, paused, compact = false, onshow }: Props = $props();
  const label = $derived(paused ? t("Resume") : t("Show new"));
  const description = $derived(`${label}: ${count}`);
</script>

<div class="journal-updates" class:compact>
  <Tooltip value={description}>
    <Button small type="button" class="pending" aria-label={description} onclick={onshow}>
      <MoveUp size={compact ? 14 : 18} aria-hidden="true" />
      {#if !compact}<span>{label}</span>{/if}
      <span class="count" aria-hidden="true">{count}</span>
    </Button>
  </Tooltip>
</div>

<style>
  .journal-updates {
    display: flex;
    justify-content: center;
    margin-block: var(--space-2);
  }
  .journal-updates :global(button.pending) {
    flex: 0 1 auto;
    align-self: flex-start;
    gap: var(--space-2);
    min-height: 2.5rem;
    padding: var(--space-1) var(--space-3);
    border-color: color-mix(in oklab, var(--accent) 50%, var(--bg-light-extra));
    background: var(--bg-dark);
    color: var(--text);
    font-size: var(--text-small);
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
  .compact {
    margin: 0;
  }
  .compact :global(button.pending) {
    width: var(--journal-updates-width, 3.25rem);
    min-height: 1.75rem;
    gap: var(--space-1);
    padding: 0.1rem 0.125rem;
    font-size: var(--text-caption);
  }
  .compact .count {
    min-width: 0;
    padding: 0;
    background: transparent;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
