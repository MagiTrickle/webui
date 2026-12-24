<script lang="ts">
  import { getContext } from "svelte";

  import RuleList from "../../../../shared/components/layout/RuleList.svelte";
  import EdgeNumberInput from "../../../../shared/components/ui/EdgeNumberInput.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import SubscriptionFrame from "../../../../shared/modules/subscriptions/SubscriptionFrame.svelte";
  import SubscriptionInfo from "../../../../shared/modules/subscriptions/SubscriptionInfo.svelte";
  import SubscriptionRuleRow from "../../../../shared/modules/subscriptions/SubscriptionRuleRow.svelte";
  import InterfaceSelect from "../../../components/ui/InterfaceSelect.svelte";
  import { SUBSCRIPTIONS_STORE_CONTEXT, type SubscriptionsStore } from "../subscriptions.svelte";
  import FetchInterfaceSelect from "./FetchInterfaceSelect.svelte";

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
  let urlError = $derived(subscription ? store.subscriptionUrlErrors.get(subscription.id) : null);
</script>

{#if subscription}
  <SubscriptionFrame {subscription} {subscription_index} {store}>
    {#snippet info()}
      <SubscriptionInfo
        {subscription}
        {urlError}
        normalize={() => store.normalizeSubscriptionUrl(subscription_index)}
        errors={store.hasInvalidRules(subscription_index)
          ? ruleErrors(store, subscription_index)
          : undefined}
      >
        {#snippet inlineDownload()}
          <span class="update-interval update-fetch">
            <span class="update-sep">•</span>
            <span class="interval-label">{t("via")}</span>
            <FetchInterfaceSelect
              bind:value={subscription.fetchInterface}
              class="subscription-fetch-interface"
              title={t("Interface to download the list through")}
            />
          </span>
        {/snippet}
      </SubscriptionInfo>
    {/snippet}
    {#snippet destination()}
      <InterfaceSelect bind:interface={subscription.interface} class="subscription-interface" />
    {/snippet}
    {#snippet extra()}
      <EdgeNumberInput
        title={t("Subscription priority")}
        label={`${t("Subscription priority")}: ${subscription.name}`}
        bind:value={subscription.priority}
      />
    {/snippet}

    <RuleList
      panelId={subscription.id}
      kind="subscription"
      rules={subscription.rules}
      indices={store.search.indices(subscription)}
    >
      {#snippet children(rule, originalIndex, i)}
        <SubscriptionRuleRow
          {rule}
          subscriptionId={subscription.id}
          focused={store.focus.highlighted === rule.id}
          invalid={!isValidRule(rule)}
          onTypeChange={() => store.invalidateRulesValidity(subscription_index)}
          rule_index={originalIndex}
          {subscription_index}
          style={i % 2 ? "" : "background-color: var(--bg-light)"}
        />
      {/snippet}
    </RuleList>
  </SubscriptionFrame>
{/if}

<style>
  .update-sep {
    opacity: 0.5;
  }

  .update-interval {
    display: inline-flex;
    align-items: center;
  }

  /* The separator lives inside the block so it wraps to the next line with it. */
  .update-fetch .update-sep {
    margin-right: 0.3rem;
  }

  :global(.subscription-panel .update-interval [data-select-trigger]) {
    padding: 0.1rem 0.3rem;
    font-size: 0.85rem;
    color: var(--text-2);
  }

  :global(.subscription-panel .update-interval .selected-value) {
    padding-left: 0;
  }

  :global(.subscription-panel .update-interval .selected-description) {
    display: none;
  }
</style>
