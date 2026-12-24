<script lang="ts">
  import { t } from "../../../../shared/data/locale.svelte";
  import { navigation } from "../../../data/navigation.svelte";

  import { RSS } from "../../../../shared/components/ui/icons";
  import { toast } from "../../../../shared/utils/events";
  import type { JournalMatch } from "../types";

  type Props = { match: JournalMatch; struck?: boolean };
  let { match, struck = false }: Props = $props();
  function colorOf(match: JournalMatch) {
    if (match.kind !== "group") return undefined;
    return navigation.groups?.data.find((group) => group.id === match.id)?.color;
  }

  async function jump(match: JournalMatch) {
    if (match.kind === "group") {
      if (!navigation.focusGroupRule(match.id, match.ruleId)) {
        toast.warning(t("The rule is no longer there: it was changed or deleted"));
      }
      return;
    }
    const result = await navigation.focusSubscriptionRule(match.id, match.ruleId);
    if (result === "unsaved") {
      toast.warning(
        t(
          "The rule is not in the subscriptions shown here: save their changes or reload the page and try again",
        ),
      );
    } else if (result === "missing") {
      toast.warning(t("The rule is no longer there: it was changed or deleted"));
    }
  }
</script>

<button
  type="button"
  class="match"
  class:struck
  style:--match-color={colorOf(match) ?? "var(--text-2)"}
  onclick={() => jump(match)}
  title={`${t("Go to rule")}: ${match.ruleType} ${match.rule}`}
>
  {#if match.kind === "group"}
    <span class="dot"></span>
  {:else}
    <RSS size={14} strokeWidth={3} />
  {/if}
  <span class="match-name">{match.name || match.id}</span>
</button>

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
    cursor: pointer;
  }

  .match:hover {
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
