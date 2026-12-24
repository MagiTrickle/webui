<script module lang="ts">
  import { intervals } from "../../../../shared/modules/subscriptions/IntervalSelect.svelte";

  export const intervalOptions = [{ value: 0, labelKey: "manually" }, ...intervals];
</script>

<script lang="ts">
  import { getContext, tick, type Snippet } from "svelte";

  import RuleList from "../../../../shared/components/layout/RuleList.svelte";
  import EdgeNumberInput from "../../../../shared/components/ui/EdgeNumberInput.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import SubscriptionFrame from "../../../../shared/modules/subscriptions/SubscriptionFrame.svelte";
  import SubscriptionInfo from "../../../../shared/modules/subscriptions/SubscriptionInfo.svelte";
  import SubscriptionRuleRow from "../../../../shared/modules/subscriptions/SubscriptionRuleRow.svelte";
  import RouteSelect from "../../../components/ui/RouteSelect.svelte";
  import { SUBSCRIPTIONS_STORE_CONTEXT, type SubscriptionsStore } from "../subscriptions.svelte";
  import FetchInterfaceSelect from "./FetchInterfaceSelect.svelte";

  import { Network } from "../../../../shared/components/ui/icons";
  import { ruleErrors } from "../../../../shared/modules/rule-errors";
  import type { SubscriptionRule } from "../../../types";
  import { ipAddressColumnWidth } from "../../../utils/ip-address-column";
  import { subscriptionRulePattern } from "../../../utils/subscription-pattern";

  type Props = {
    destination?: Snippet;
    showFetchInterface?: boolean;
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
    showFetchInterface = true,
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
  let urlError = $derived(subscription ? store.subscriptionUrlErrors.get(subscription.id) : null);

  async function handleTypeChange() {
    store.markDataRevision();
    await tick();
    store.checkRulesValidityState();
  }
</script>

{#if subscription}
  <SubscriptionFrame {subscription} {subscription_index} {dragScope} {store}>
    {#snippet info()}
      <SubscriptionInfo
        {subscription}
        {urlError}
        errors={store.invalidRulePanels.has(subscription.id)
          ? ruleErrors(store, subscription_index, subscriptionRulePattern)
          : undefined}
        normalize={() => store.normalizeSubscriptionUrl(subscription_index)}
        {intervalOptions}
      >
        {#snippet download()}
          {#if showFetchInterface}
            <span class="download-line">
              <span class="icon-wrap"><Network size={14} /></span>
              <span class="download-label">{t("Download via")}</span>
              <FetchInterfaceSelect bind:value={subscription.fetchInterface} />
            </span>
          {/if}
        {/snippet}
      </SubscriptionInfo>
    {/snippet}
    {#snippet destination()}
      {#if customDestination}
        {@render customDestination()}
      {:else}
        <RouteSelect bind:interface={subscription.interface} bind:profile={subscription.profile} />
      {/if}
    {/snippet}
    {#snippet extra()}
      <EdgeNumberInput
        title={t("Subscription priority")}
        label={`${t("Subscription priority")}: ${subscription.name}`}
        bind:value={subscription.priority}
      />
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

<style>
  :global(.subscription-panel .subscription-name) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .download-line {
    display: flex;
    align-items: center;
    gap: 0;
    min-width: 0;
    max-width: 100%;
  }

  .download-line > span {
    flex-shrink: 0;
  }

  .download-line > .icon-wrap {
    margin-right: 0.3rem;
  }

  .download-label {
    margin-right: 0.25em;
  }

  .download-line :global([data-select-trigger]),
  :global(.subscription-panel .update-interval [data-select-trigger]) {
    padding: 0;
    font: inherit;
    color: inherit;
  }

  .download-line :global(.selected),
  :global(.subscription-panel .update-interval .selected) {
    gap: 0.25em;
  }

  .download-line :global(.selected-text),
  :global(.subscription-panel .update-interval .selected-text) {
    height: auto;
  }

  .download-line :global(.selected-value),
  :global(.subscription-panel .update-interval .selected-value) {
    padding-left: 0;
    line-height: inherit;
  }

  .icon-wrap {
    display: flex;
    align-items: center;
    opacity: 0.7;
  }
  :global(.subscription-panel .update-interval) {
    gap: 0.25em;
  }
  :global(.subscription-panel .update-interval [data-select-content]) {
    z-index: 1;
  }

  @media (min-width: 701px) {
    :global(.subscription-panel .update-line) {
      flex-wrap: nowrap;
    }
    :global(.subscription-panel .update-text) {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    :global(.subscription-panel .update-interval) {
      flex-shrink: 0;
    }
  }
</style>
