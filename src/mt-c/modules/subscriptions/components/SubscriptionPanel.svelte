<script lang="ts">
  import { Collapsible } from "bits-ui";
  import { getContext, onMount, tick, type Snippet } from "svelte";

  import Button from "../../../../shared/components/ui/Button.svelte";
  import DropdownMenu from "../../../../shared/components/ui/DropdownMenu.svelte";
  import Switch from "../../../../shared/components/ui/Switch.svelte";
  import Tooltip from "../../../../shared/components/ui/Tooltip.svelte";
  import VirtualList from "../../../../shared/components/ui/VirtualList.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import type { VirtualMeasurement } from "../../../../shared/lib/virtual/size-estimate.svelte";
  import { intervals } from "../../../../shared/modules/subscriptions/IntervalSelect.svelte";
  import SubscriptionInfo from "../../../../shared/modules/subscriptions/SubscriptionInfo.svelte";
  import EdgeNumberInput from "../../../components/ui/EdgeNumberInput.svelte";
  import RouteSelect from "../../../components/ui/RouteSelect.svelte";
  import { SUBSCRIPTIONS_STORE_CONTEXT, type SubscriptionsStore } from "../subscriptions.svelte";
  import FetchInterfaceSelect from "./FetchInterfaceSelect.svelte";
  import SubscriptionRuleRow from "./SubscriptionRuleRow.svelte";

  import {
    Delete,
    Dots,
    Grip,
    GroupCollapse,
    GroupExpand,
    Network,
    Refresh,
  } from "../../../../shared/components/ui/icons";
  import { createDragPreview, draggable } from "../../../../shared/lib/dnd";
  import type { SubscriptionRule } from "../../../types";
  import { ipAddressColumnWidth } from "../../../utils/ip-address-column";

  type Props = {
    destination?: Snippet;
    showFetchInterface?: boolean;
    ruleTypeCell?: Snippet<[SubscriptionRule]>;
    typeColumnLabel?: string;
    ruleAddress?: (rule: SubscriptionRule) => string;
    dragScope?: string;
    intervalOptions?: typeof intervals;
    subscription_index: number;
    active?: boolean;
    ruleEstimate: number;
    onmeasureRules: (measurements: readonly VirtualMeasurement[]) => void;
  };

  let {
    subscription_index,
    active = true,
    ruleEstimate,
    onmeasureRules,
    destination,
    showFetchInterface = true,
    ruleTypeCell,
    typeColumnLabel,
    ruleAddress,
    dragScope = "subscription",
    intervalOptions = intervals,
  }: Props = $props();

  const store = getContext<SubscriptionsStore>(SUBSCRIPTIONS_STORE_CONTEXT);
  if (!store) {
    throw new Error("SubscriptionsStore context is missing");
  }

  let ruleList = $state<VirtualList>();
  onMount(() => {
    const id = store.data[subscription_index].id;
    store.ruleScrollers.set(id, async (ruleId) => {
      await tick();
      const index =
        searchActive && visibleRuleIndices
          ? visibleRuleIndices.findIndex((i) => subscription.rules[i]?.id === ruleId)
          : subscription.rules.findIndex((rule) => rule.id === ruleId);
      if (index >= 0) await ruleList?.scrollToIndex(index, "center");
    });
    return () => {
      store.ruleScrollers.delete(id);
    };
  });

  let client_width = $state<number>(Infinity);
  let is_desktop = $derived(client_width > 668);

  let subscription = $derived(store.data[subscription_index]);
  // Size against all source rows, not just the virtual or filtered window.
  const addressWidth = $derived(
    ruleAddress && subscription ? ipAddressColumnWidth(subscription.rules, ruleAddress) : undefined,
  );
  let searchActive = $derived(store.searchActive);
  let visibleRuleIndices = $derived(store.visibilityMap.get(subscription_index));
  let effectiveOpen = $derived(subscription ? (store.open_state[subscription.id] ?? false) : false);
  let urlError = $derived(subscription ? store.subscriptionUrlErrors.get(subscription.id) : null);

  function toggleOpen() {
    if (!subscription) return;
    store.open_state[subscription.id] = !effectiveOpen;
  }

  let totalRulesCount = $derived(
    subscription && searchActive && Array.isArray(visibleRuleIndices)
      ? visibleRuleIndices.length
      : (subscription?.rules.length ?? 0),
  );

  // Keep the source collection in the store; only visible rows create components.
  function originalRuleIndex(index: number) {
    return searchActive && Array.isArray(visibleRuleIndices) ? visibleRuleIndices[index] : index;
  }

  type SubscriptionDnD = {
    group_id: string;
    group_index: number;
    name: string;
    count: number;
  };
</script>

<svelte:window bind:innerWidth={client_width} />

{#if subscription}
  <div
    class="subscription-panel"
    role="listitem"
    data-uuid={subscription.id}
    use:draggable={{
      data: {
        group_id: subscription.id,
        group_index: subscription_index,
        name: subscription.name,
        count: subscription.rules.length,
      } as SubscriptionDnD,
      scope: dragScope,
      handle: ".subscription-grip",
      effects: { effectAllowed: "move", dropEffect: "move" },
      dragImage: (node) =>
        createDragPreview({
          sourceEl: (node.querySelector(".subscription-header") ?? node) as HTMLElement,
          label: subscription.name || "subscription",
          gripSelector: ".subscription-grip",
          count: subscription.rules.length,
        }),
    }}
  >
    <Collapsible.Root open={effectiveOpen} onOpenChange={toggleOpen}>
      <div class="subscription-header">
        <div class="subscription-left">
          <div class="subscription-grip" title={t("Drag Subscription")}>
            <Grip />
          </div>
          <SubscriptionInfo
            {subscription}
            {urlError}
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
        </div>

        <div class="subscription-actions">
          <div class="action interface">
            {#if destination}
              {@render destination()}
            {:else}
              <RouteSelect
                bind:interface={subscription.interface}
                bind:profile={subscription.profile}
              />
            {/if}
          </div>

          <div class="action toggle">
            <Tooltip
              value={t(subscription.enable ? "Disable Subscription" : "Enable Subscription")}
            >
              <Switch class="enable-subscription" bind:checked={subscription.enable} />
            </Tooltip>
          </div>

          <div class="action sync">
            <Tooltip value={t("Sync Subscription")}>
              <Button small onclick={() => store.syncSubscription(subscription_index)}>
                <Refresh size={20} />
              </Button>
            </Tooltip>
          </div>

          <div class="action delete">
            {#if is_desktop}
              <Tooltip value={t("Delete Subscription")}>
                <Button small onclick={() => store.deleteSubscription(subscription_index)}>
                  <Delete size={20} />
                </Button>
              </Tooltip>
            {:else}
              <DropdownMenu>
                {#snippet trigger()}
                  <Dots size={20} />
                {/snippet}
                {#snippet item1()}
                  <Button general onclick={() => store.syncSubscription(subscription_index)}>
                    <div class="dd-icon"><Refresh size={20} /></div>
                    <div class="dd-label">{t("Sync")}</div>
                  </Button>
                {/snippet}
                {#snippet item2()}
                  <Button general onclick={() => store.deleteSubscription(subscription_index)}>
                    <div class="dd-icon"><Delete size={20} /></div>
                    <div class="dd-label">{t("Delete Subscription")}</div>
                  </Button>
                {/snippet}
              </DropdownMenu>
            {/if}
          </div>

          <div class="action collapse">
            <Tooltip value={t(effectiveOpen ? "Collapse" : "Expand")}>
              <Collapsible.Trigger>
                {#if effectiveOpen}
                  <GroupCollapse size={20} />
                {:else}
                  <GroupExpand size={20} />
                {/if}
              </Collapsible.Trigger>
            </Tooltip>
          </div>
        </div>
        <EdgeNumberInput
          title={t("Subscription priority")}
          label={`${t("Subscription priority")}: ${subscription.name}`}
          bind:value={subscription.priority}
        />
      </div>

      <Collapsible.Content>
        {#snippet child({ props })}
          {#if effectiveOpen}
            <div {...props} class:subscription-rules-scroll={!!ruleAddress}>
              <div
                class="subscription-rules-table"
                class:has-address={!!ruleAddress}
                style:--subscription-address-width={addressWidth}
              >
                {#if totalRulesCount > 0}
                  <div class="subscription-rules-header">
                    <div class="subscription-rules-header-column total">
                      #{totalRulesCount}
                    </div>
                    {#snippet patternHeader()}
                      <div class="subscription-rules-header-column pattern">{t("Pattern")}</div>
                    {/snippet}
                    {#if ruleAddress}
                      <div class="subscription-rules-header-column">{t("IP address")}</div>
                    {:else}
                      {@render patternHeader()}
                    {/if}
                    <div class="subscription-rules-header-column">
                      {typeColumnLabel ?? t("Type")}
                    </div>
                    {#if ruleAddress}
                      {@render patternHeader()}
                    {/if}
                    <div class="subscription-rules-header-column">{t("Enabled")}</div>
                  </div>
                {/if}
                <div class="subscription-rules">
                  {#if totalRulesCount > 0}
                    <VirtualList
                      bind:this={ruleList}
                      recycle
                      count={totalRulesCount}
                      getKey={(index) => subscription.rules[originalRuleIndex(index)].id}
                      estimateSize={ruleEstimate}
                      measurementKey={subscription.rules}
                      onmeasure={onmeasureRules}
                      active={active && effectiveOpen}
                      revision={visibleRuleIndices ?? subscription.rules}
                    >
                      {#snippet children(index)}
                        {@const originalIndex = originalRuleIndex(index)}
                        <SubscriptionRuleRow
                          {ruleTypeCell}
                          {typeColumnLabel}
                          address={ruleAddress?.(subscription.rules[originalIndex])}
                          key={subscription.rules[originalIndex].id}
                          bind:rule={subscription.rules[originalIndex]}
                          rule_index={originalIndex}
                          {subscription_index}
                          style={index % 2 ? "" : "background-color: var(--bg-light)"}
                        />
                      {/snippet}
                    </VirtualList>
                  {/if}
                </div>
              </div>
            </div>
          {:else}
            <div id={typeof props.id === "string" ? props.id : undefined} hidden></div>
          {/if}
        {/snippet}
      </Collapsible.Content>
    </Collapsible.Root>
  </div>
{/if}

<style>
  .subscription-panel {
    background-color: var(--bg-medium);
    border-radius: 0.5rem;
    border: 1px solid var(--bg-light-extra);
    transition:
      transform 0.12s ease,
      opacity 0.12s ease,
      box-shadow 0.12s ease;
  }

  .subscription-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 2rem 0.5rem 0.5rem;
    border-radius: 0.5rem;
    background-color: var(--bg-light);
    position: relative;
  }

  .subscription-left {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex: 1;
    min-width: 0;
  }

  .subscription-grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-right: 0.1rem;
    margin-left: 0.1rem;
    color: var(--text-2);
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-user-drag: none;

    &:hover {
      color: var(--text);
    }
  }

  .subscription-panel :global(.subscription-url-input.invalid) {
    color: var(--red);
    border-bottom-color: var(--red);
  }
  .subscription-panel :global(.subscription-name) {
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
  .subscription-panel :global(.update-interval [data-select-trigger]) {
    padding: 0;
    font: inherit;
    color: inherit;
  }

  .download-line :global(.selected),
  .subscription-panel :global(.update-interval .selected) {
    gap: 0.25em;
  }

  .download-line :global(.selected-text),
  .subscription-panel :global(.update-interval .selected-text) {
    height: auto;
  }

  .download-line :global(.selected-value),
  .subscription-panel :global(.update-interval .selected-value) {
    padding-left: 0;
    line-height: inherit;
  }

  .icon-wrap {
    display: flex;
    align-items: center;
    opacity: 0.7;
  }
  .subscription-actions {
    min-height: 2.25rem;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    flex-shrink: 0;

    &:global([data-switch-root]) {
      margin: 0 0.3rem;
    }
  }

  .subscription-actions .action {
    display: inline-flex;
    align-items: center;
  }

  .subscription-panel :global(.update-interval) {
    gap: 0.25em;
  }
  .subscription-panel :global(.update-interval [data-select-content]) {
    z-index: 1;
  }

  .subscription-rules-header {
    display: grid;
    grid-template-columns: var(--subscription-rules-columns, minmax(2.5rem, auto) 5.5fr 1fr 0.6fr);
    gap: 0.5rem;
    align-items: center;
    font-size: 0.9rem;
    color: var(--text-2);
    padding: 0.6rem 0 0.2rem 0;
    border-bottom: 1px solid var(--bg-light-extra);
  }

  .subscription-rules-header-column {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;

    &.total {
      padding-left: 0.2rem;
      padding-right: 0.2rem;
    }
  }

  .subscription-rules-scroll {
    min-width: 0;
    max-width: 100%;
    overflow-x: auto;
  }

  .subscription-rules-table.has-address {
    --subscription-rules-columns: 2.5rem var(--subscription-address-width) 7rem minmax(12rem, 1fr)
      5rem;
    min-width: calc(28.7rem + var(--subscription-address-width));
    font-size: 1rem;
  }

  .has-address .subscription-rules-header {
    /* ch must resolve against the same font size as the row grid. */
    font-size: 1rem;
    padding-inline: 0.1rem;
  }

  .has-address .subscription-rules-header-column {
    font-size: 0.9rem;
  }

  @media (min-width: 701px) {
    .subscription-panel :global(.update-line) {
      flex-wrap: nowrap;
    }
    .subscription-panel :global(.update-text) {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .subscription-panel :global(.update-interval) {
      flex-shrink: 0;
    }
  }

  @media (max-width: 700px) {
    .subscription-rules-table.has-address {
      /* Keep IP / Type / Pattern stacked on mobile, like manual Hosts rules. */
      min-width: calc(8.95rem + var(--subscription-address-width));
    }

    .has-address .subscription-rules-header {
      display: none;
    }

    .subscription-header {
      display: flex;
      flex-direction: column;
      align-items: start;
      justify-content: center;
    }

    .subscription-left {
      width: 100%;
    }

    .subscription-grip {
      display: none;
    }

    .subscription-actions {
      width: 100%;
      justify-content: flex-start;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-left: 0;
      margin-top: 0;
    }

    .subscription-actions .action.interface {
      flex: 0 1 auto;
      min-width: 100px;
    }

    .subscription-actions .action.toggle {
      margin-left: auto;
    }

    .subscription-actions .action.sync {
      display: none;
    }

    .subscription-rules-header {
      height: 1px;
      padding: 0;
      border: none;
      & .subscription-rules-header-column {
        display: none;
      }
    }
  }
</style>
