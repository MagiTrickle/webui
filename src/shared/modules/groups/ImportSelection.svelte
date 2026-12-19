<script lang="ts">
  import Button from "../../components/ui/Button.svelte";
  import { t } from "../../data/locale.svelte";

  import { Check, Scan } from "../../components/ui/icons";

  let {
    selected,
    total,
    selectAll,
    disabled = false,
  }: {
    selected: number;
    total: number;
    selectAll: (value: boolean) => void;
    disabled?: boolean;
  } = $props();
</script>

<div class="controls-row">
  <div class="controls">
    <Button type="button" disabled={disabled || !total} onclick={() => selectAll(true)}>
      <Check size={16} /><span class="with-icon">{t("All")}</span>
    </Button>
    <Button type="button" disabled={disabled || !total} onclick={() => selectAll(false)}>
      <Scan size={16} /><span class="with-icon">{t("Reset")}</span>
    </Button>
  </div>
  <div class="selected-count">{selected} / {total}</div>
</div>

<style>
  .controls-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .controls {
    display: inline-flex;
    gap: 0.5rem;
  }

  .with-icon {
    margin-left: 0.25rem;
  }

  .selected-count {
    font-size: 0.85rem;
    color: var(--text-2);
  }
</style>
