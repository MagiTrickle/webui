<script lang="ts">
  import { Collapsible } from "bits-ui";
  import { getContext, tick } from "svelte";
  import { slide } from "svelte/transition";

  import Pagination from "../../../../shared/components/Pagination.svelte";
  import AlertIndicator from "../../../../shared/components/ui/AlertIndicator.svelte";
  import Button from "../../../../shared/components/ui/Button.svelte";
  import DropdownMenu from "../../../../shared/components/ui/DropdownMenu.svelte";
  import Switch from "../../../../shared/components/ui/Switch.svelte";
  import Tooltip from "../../../../shared/components/ui/Tooltip.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import SubscriptionInfo from "../../../../shared/modules/subscriptions/SubscriptionInfo.svelte";
  import RulesHeader from "../../../components/layout/RulesHeader.svelte";
  import InterfaceSelect from "../../../components/ui/InterfaceSelect.svelte";
  import { SUBSCRIPTIONS_STORE_CONTEXT, type SubscriptionsStore } from "../subscriptions.svelte";
  import FetchInterfaceSelect from "./FetchInterfaceSelect.svelte";
  import SubscriptionRuleRow from "./SubscriptionRuleRow.svelte";

  import {
    Delete,
    Dots,
    Grip,
    GroupCollapse,
    GroupExpand,
    Refresh,
  } from "../../../../shared/components/ui/icons";
  import { createDragPreview, draggable } from "../../../../shared/lib/dnd";
  import { isValidRule } from "../../../../shared/utils/rule-validators";
  import { type SubscriptionRule } from "../../../types";

  type Props = {
    subscription_index: number;
  };

  let { subscription_index }: Props = $props();

  const store = getContext<SubscriptionsStore>(SUBSCRIPTIONS_STORE_CONTEXT);
  if (!store) {
    throw new Error("SubscriptionsStore context is missing");
  }

  const PAGE_SIZE = 50;
  let currentPage = $state(1);

  let client_width = $state<number>(Infinity);
  let is_desktop = $derived(client_width > 668);

  let subscription = $derived(store.data[subscription_index]);
  let searchActive = $derived(store.searchActive);
  let visibleRuleIndices = $derived(store.visibilityMap.get(subscription_index));
  let effectiveOpen = $derived(subscription ? (store.open_state[subscription.id] ?? false) : false);
  let urlError = $derived(subscription ? store.subscriptionUrlErrors.get(subscription.id) : null);
  let hasInvalidRules = $derived.by(() => {
    store.dataRevision;
    return subscription ? subscription.rules.some((rule) => !isValidRule(rule)) : false;
  });
  let invalidReason = $derived.by(() => {
    const reasons: string[] = [];
    if (urlError) reasons.push(t(urlError));
    if (hasInvalidRules) reasons.push(t("Invalid rules"));
    return reasons.join(" · ");
  });

  function toggleOpen() {
    if (!subscription) return;
    store.open_state[subscription.id] = !effectiveOpen;
  }

  function slideParams() {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return searchActive || reduced ? { duration: 0 } : {};
  }

  let totalRulesCount = $derived(
    subscription && searchActive && Array.isArray(visibleRuleIndices)
      ? visibleRuleIndices.length
      : (subscription?.rules.length ?? 0),
  );

  let usePagination = $derived(totalRulesCount > PAGE_SIZE);

  $effect(() => {
    if (searchActive && visibleRuleIndices) {
      currentPage = 1;
    }
  });

  $effect(() => {
    const maxPage = Math.ceil(totalRulesCount / PAGE_SIZE);
    if (currentPage > maxPage && maxPage > 0) {
      currentPage = 1;
    }
  });

  let displayedRules = $derived.by(() => {
    if (!subscription || !effectiveOpen) return [];
    const filtered = searchActive && Array.isArray(visibleRuleIndices) ? visibleRuleIndices : null;
    const total = filtered ? filtered.length : subscription.rules.length;
    const startIndex = usePagination ? (currentPage - 1) * PAGE_SIZE : 0;
    const endIndex = usePagination ? Math.min(startIndex + PAGE_SIZE, total) : total;

    const rulesToRender: { rule: SubscriptionRule; originalIndex: number }[] = [];
    for (let i = startIndex; i < endIndex; i++) {
      const idx = filtered ? filtered[i] : i;
      const rule = subscription.rules[idx];
      if (rule) rulesToRender.push({ rule, originalIndex: idx });
    }
    return rulesToRender;
  });

  $effect(() => {
    if (!subscription) return;
    const request = store.focusRequest;
    if (!request || request.subscriptionId !== subscription.id) return;

    const sourceIndices =
      searchActive && Array.isArray(visibleRuleIndices)
        ? visibleRuleIndices
        : subscription.rules.map((_, index) => index);
    const position = sourceIndices.findIndex(
      (idx) => subscription.rules[idx]?.id === request.ruleId,
    );
    if (position >= 0) currentPage = Math.floor(position / PAGE_SIZE) + 1;
    store.consumeFocusRequest(request.nonce);

    void tick().then(() =>
      requestAnimationFrame(() => {
        const target =
          document.querySelector<HTMLElement>(
            `.subscription-rule[data-subscription-uuid="${subscription.id}"][data-uuid="${request.ruleId}"]`,
          ) ??
          document.querySelector<HTMLElement>(
            `.subscription-panel[data-uuid="${subscription.id}"]`,
          );
        if (!target) return;
        const rect = target.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }),
    );
  });

  let reportedFinished = false;
  $effect(() => {
    if (searchActive) return;
    if (!reportedFinished && subscription) {
      reportedFinished = true;
      store.handleSubscriptionFinished();
    }
  });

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
      scope: "subscription",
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
            warning={Boolean(invalidReason)}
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
          {#if invalidReason}
            <div class="subscription-invalid-indicator">
              <AlertIndicator tooltip={invalidReason} />
            </div>
          {/if}
        </div>

        <div class="subscription-actions">
          <div class="action interface">
            <InterfaceSelect
              bind:interface={subscription.interface}
              class="subscription-interface"
            />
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
      </div>

      <Collapsible.Content forceMount>
        {#snippet child({ props, open })}
          {#if open}
            <div {...props} transition:slide={slideParams()}>
              {#if totalRulesCount > 0}
                <RulesHeader
                  total={totalRulesCount}
                  class="subscription-rules-header"
                  columnClass="subscription-rules-header-column"
                />
              {/if}
              <div class="subscription-rules">
                {#if totalRulesCount > 0}
                  {#each displayedRules as { rule, originalIndex }, i (rule.id)}
                    <SubscriptionRuleRow
                      key={rule.id}
                      data-uuid={rule.id}
                      data-subscription-uuid={subscription.id}
                      data-focused={store.focusedRuleId === rule.id ? "true" : undefined}
                      bind:rule={subscription.rules[originalIndex]}
                      rule_index={originalIndex}
                      {subscription_index}
                      style={i % 2 ? "" : "background-color: var(--bg-light)"}
                    />
                  {/each}
                {/if}
              </div>
              {#if usePagination}
                <Pagination totalItems={totalRulesCount} pageSize={PAGE_SIZE} bind:currentPage />
              {/if}
            </div>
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
    padding: 0.5rem;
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

  .subscription-invalid-indicator {
    display: inline-flex;
    align-items: center;
    margin-right: -0.5rem;
    flex-shrink: 0;
  }

  .subscription-actions {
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

  .subscription-panel :global(.update-interval [data-select-trigger]) {
    padding: 0.1rem 0.3rem;
    font-size: 0.85rem;
    color: var(--text-2);
  }

  .subscription-panel :global(.update-interval .selected-value) {
    padding-left: 0;
  }

  .subscription-panel :global(.update-interval .selected-description) {
    display: none;
  }



  @media (max-width: 700px) {
    .subscription-header {
      display: flex;
      flex-direction: column;
      align-items: start;
      justify-content: center;
    }

    .subscription-left {
      width: 100%;
      position: relative;
    }

    .subscription-invalid-indicator {
      position: absolute;
      top: 0;
      right: 0;
      margin-right: 0;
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
      flex: 1 1 160px;
      min-width: 140px;
    }

    .subscription-actions .action.toggle {
      margin-left: auto;
    }

    .subscription-actions .action.sync {
      display: none;
    }
  }
</style>
