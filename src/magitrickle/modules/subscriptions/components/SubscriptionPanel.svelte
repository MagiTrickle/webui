<script lang="ts">
  import { getContext } from "svelte";

  import RuleList from "../../../../shared/components/layout/RuleList.svelte";
  import SubscriptionFrame from "../../../../shared/modules/subscriptions/SubscriptionFrame.svelte";
  import SubscriptionRuleRow from "../../../../shared/modules/subscriptions/SubscriptionRuleRow.svelte";
  import InterfaceSelect from "../../../components/ui/InterfaceSelect.svelte";
  import { SUBSCRIPTIONS_STORE_CONTEXT, type SubscriptionsStore } from "../subscriptions.svelte";

  import { ruleErrors } from "../../../../shared/modules/rule-errors";
  import { isValidRule } from "../../../../shared/utils/rule-validators";

  type Props = {
    subscription_index: number;
  };

  let { subscription_index }: Props = $props();

  const store = getContext<SubscriptionsStore>(SUBSCRIPTIONS_STORE_CONTEXT);
  if (!store) {
    throw new Error("SubscriptionsStore context is missing");
  }

  let subscription = $derived(store.data[subscription_index]);
</script>

{#if subscription}
  {@const indices = store.search.indices(subscription)}
  {@const highlight = indices ? store.search.query : undefined}
  <SubscriptionFrame
    {subscription}
    {subscription_index}
    {store}
    highlight={indices === null ? store.search.query : undefined}
    errors={store.hasInvalidRules(subscription_index)
      ? ruleErrors(store, subscription_index)
      : undefined}
  >
    {#snippet destination()}
      <InterfaceSelect bind:interface={subscription.interface} class="subscription-interface" />
    {/snippet}

    <RuleList panelId={subscription.id} kind="subscription" rules={subscription.rules} {indices}>
      {#snippet children(rule, originalIndex, i)}
        <SubscriptionRuleRow
          {rule}
          subscriptionId={subscription.id}
          focused={store.focus.highlighted === rule.id}
          invalid={!isValidRule(rule)}
          {highlight}
          onTypeChange={() => store.invalidateRulesValidity(subscription_index)}
          rule_index={originalIndex}
          {subscription_index}
          style={i % 2 ? "" : "background-color: var(--bg-light)"}
        />
      {/snippet}
    </RuleList>
  </SubscriptionFrame>
{/if}
