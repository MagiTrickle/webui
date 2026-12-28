<script module lang="ts">
  import { intervals } from "../../../../shared/modules/subscriptions/IntervalSelect.svelte";

  export const intervalOptions = [{ value: 0, labelKey: "manually" }, ...intervals];
</script>

<script lang="ts">
  import { getContext, type Snippet, tick } from "svelte";

  import RuleList from "../../../../shared/components/layout/RuleList.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import SubscriptionFrame from "../../../../shared/modules/subscriptions/SubscriptionFrame.svelte";
  import SubscriptionRuleRow from "../../../../shared/modules/subscriptions/SubscriptionRuleRow.svelte";
  import RouteSelect from "../../../components/ui/RouteSelect.svelte";
  import { SUBSCRIPTIONS_STORE_CONTEXT, type SubscriptionsStore } from "../subscriptions.svelte";

  import { ruleErrors } from "../../../../shared/modules/rule-errors";
  import type { SubscriptionRule } from "../../../types";
  import { isFetchInterface } from "../../../utils/fetch-interface";
  import { ipAddressColumnWidth } from "../../../utils/ip-address-column";
  import { subscriptionRulePattern } from "../../../utils/subscription-pattern";

  type Props = {
    destination?: Snippet;
    ruleTypeCell?: Snippet<[SubscriptionRule]>;
    ruleAddress?: (rule: SubscriptionRule) => string;
    dragScope?: string;
    subscription_index: number;
    active?: boolean;
  };

  let {
    subscription_index,
    active = true,
    destination: customDestination,
    ruleTypeCell,
    ruleAddress,
    dragScope = "subscription",
  }: Props = $props();

  const store = getContext<SubscriptionsStore>(SUBSCRIPTIONS_STORE_CONTEXT);
  if (!store) {
    throw new Error("SubscriptionsStore context is missing");
  }

  let subscription = $derived(store.data[subscription_index]);
  // Size against all source rows, not just the virtual or filtered window.
  const addressWidth = $derived(
    ruleAddress && subscription ? ipAddressColumnWidth(subscription.rules, ruleAddress) : undefined,
  );

  async function handleTypeChange() {
    store.markDataRevision();
    await tick();
    store.checkRulesValidityState();
  }
</script>

{#if subscription}
  <SubscriptionFrame
    {subscription}
    {subscription_index}
    {store}
    {dragScope}
    {intervalOptions}
    {isFetchInterface}
    errors={store.invalidRulePanels.has(subscription.id)
      ? ruleErrors(store, subscription_index, subscriptionRulePattern)
      : undefined}
  >
    {#snippet destination()}
      {#if customDestination}
        {@render customDestination()}
      {:else}
        <RouteSelect bind:interface={subscription.interface} bind:profile={subscription.profile} />
      {/if}
    {/snippet}

    <div
      class:subscription-rules-scroll={!!ruleAddress}
      class:host-subscription-rules={!!addressWidth}
      style:--address-width={addressWidth}
    >
      <RuleList
        panelId={subscription.id}
        kind="subscription"
        {active}
        rules={subscription.rules}
        indices={store.search.indices(subscription)}
        leading={ruleAddress ? { label: t("IP address") } : undefined}
      >
        {#snippet children(rule, originalIndex, index)}
          {#snippet address()}
            {@const value = ruleAddress?.(rule)}
            <div class="subscription-rule-address">
              <div class="label">{t("IP address")}</div>
              <span class="host-rule-address" title={value}>{value}</span>
            </div>
          {/snippet}
          {#snippet typeCell()}{@render ruleTypeCell?.(rule)}{/snippet}
          <SubscriptionRuleRow
            {rule}
            subscriptionId={subscription.id}
            focused={store.focus.highlighted === rule.id}
            pattern={subscriptionRulePattern(rule.rule, rule.type)}
            invalid={!store.isRuleValid(subscription.id, rule)}
            onTypeChange={handleTypeChange}
            leading={ruleAddress ? address : undefined}
            typeCell={ruleTypeCell ? typeCell : undefined}
            rule_index={originalIndex}
            {subscription_index}
            style={index % 2 ? "" : "background-color: var(--bg-light)"}
          />
        {/snippet}
      </RuleList>
    </div>
  </SubscriptionFrame>
{/if}
