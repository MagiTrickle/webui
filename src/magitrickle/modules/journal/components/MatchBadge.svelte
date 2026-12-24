<script lang="ts">
  import { t } from "../../../../shared/data/locale.svelte";
  import MatchBadge from "../../../../shared/modules/journal/MatchBadge.svelte";
  import { navigation } from "../../../data/navigation.svelte";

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

<MatchBadge
  name={match.name || match.id}
  color={colorOf(match)}
  subscription={match.kind === "subscription"}
  {struck}
  onclick={() => jump(match)}
  title={`${t("Go to rule")}: ${match.ruleType} ${match.rule}`}
/>
