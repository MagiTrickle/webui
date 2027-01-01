<script lang="ts">
  import type { Snippet } from "svelte";

  import AlertIndicator from "../components/ui/AlertIndicator.svelte";
  import { t } from "../data/locale.svelte";
  import SearchHighlight from "./groups/SearchHighlight.svelte";

  type Props = {
    invalid: boolean;
    duplicate?: boolean;
    pattern?: string;
    highlight?: string;
    children?: Snippet;
  };

  let { invalid, duplicate, pattern, highlight, children }: Props = $props();
</script>

<div class="pattern-field">
  {#if children}
    {@render children()}
  {:else}
    <div class="subscription-rule-value pattern-value" class:invalid>
      {#if highlight}
        <SearchHighlight value={pattern ?? ""} query={highlight} inline />
      {:else}
        {pattern}
      {/if}
    </div>
  {/if}
  <AlertIndicator
    reserveSpace
    tooltip={invalid ? t("Invalid rule") : duplicate ? t("Duplicate rule") : ""}
    variant={invalid ? "error" : "warning"}
    class={invalid ? "rule-invalid-indicator" : "duplicate-indicator"}
  />
</div>

<style>
  .pattern-field {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    width: 100%;
    min-width: 0;
  }
  .subscription-rule-value {
    font: 1rem var(--font);
    color: var(--text);
    flex: 1;
    min-width: 0;
    padding: 2px 0;
    min-height: 1.5rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
