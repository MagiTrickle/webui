<script lang="ts">
  import { getContext, onDestroy, onMount, setContext, tick, type Snippet } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import { BulkSelection } from "../../../shared/components/bulk/selection.svelte";
  import SelectionFrame from "../../../shared/components/bulk/SelectionFrame.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import VirtualList from "../../../shared/components/ui/VirtualList.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import {
    SizeEstimate,
    type VirtualMeasurement,
  } from "../../../shared/lib/virtual/size-estimate.svelte";
  import AddSubscriptionDialog from "../../../shared/modules/subscriptions/AddSubscriptionDialog.svelte";
  import CollectionNavigation from "../../components/layout/CollectionNavigation.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import RouteSelect from "../../components/ui/RouteSelect.svelte";
  import FetchInterfaceSelect from "./components/FetchInterfaceSelect.svelte";
  import SubscriptionPanel from "./components/SubscriptionPanel.svelte";
  import SubscriptionSearch from "./components/SubscriptionSearch.svelte";
  import {
    SUBSCRIPTIONS_STORE_CONTEXT,
    SubscriptionsStore,
    type SubscriptionDragData,
    type SubscriptionDropSlotData,
  } from "./subscriptions.svelte";

  import { droppable } from "../../../shared/lib/dnd";
  import { fetcher } from "../../../shared/utils/fetcher";
  import { CONFIG_TRANSFER_CONTEXT, type ConfigTransferControls } from "../config-transfer/context";
  import {
    focusSaveValidationField,
    nextSaveValidationTarget,
    type SaveValidationTarget,
  } from "../rules/save-validation";

  type Props = {
    navigation?: Snippet;
    active?: boolean;
    onRenderComplete?: () => void;
  };

  let { active = true, onRenderComplete, navigation }: Props = $props();

  const store = new SubscriptionsStore({
    onRenderComplete: () => onRenderComplete?.(),
    isActive: () => active,
  });
  setContext(SUBSCRIPTIONS_STORE_CONTEXT, store);
  const transfer = getContext<ConfigTransferControls>(CONFIG_TRANSFER_CONTEXT);
  const unregisterTransfer = transfer.registerSubscriptions(store);

  let list: VirtualList;
  let viewportWidth = $state(1280);
  const ruleSize = new SizeEstimate({ desktop: 33, mobile: 82 });
  const panelSize = new SizeEstimate({ desktop: 100, mobile: 100 });
  const ruleEstimate = $derived(ruleSize.forWidth(viewportWidth));
  function measureRules(measurements: readonly VirtualMeasurement[]) {
    ruleSize.learn(viewportWidth, measurements);
  }
  function measurePanels(measurements: readonly VirtualMeasurement[]) {
    panelSize.learn(
      viewportWidth,
      measurements.filter(({ index }) => {
        const subscription = store.data[subscriptionIndex(index)];
        return subscription && !store.open_state[subscription.id];
      }),
    );
  }
  const visibleIndices = $derived(
    store.searchActive ? store.visibleSubscriptions.map((entry) => entry.group_index) : undefined,
  );
  const visibleCount = $derived(visibleIndices?.length ?? store.data.length);
  const subscriptionIndex = (index: number) => visibleIndices?.[index] ?? index;
  function estimateSubscription(index: number) {
    const originalIndex = subscriptionIndex(index);
    const sub = store.data[originalIndex];
    if (!sub) return 100;
    const rules = store.searchActive
      ? (store.visibilityMap.get(originalIndex)?.length ?? sub.rules.length)
      : sub.rules.length;
    return (
      panelSize.forWidth(viewportWidth) +
      (store.open_state[sub.id] && rules ? 32 + rules * ruleEstimate : 0)
    );
  }
  let listElement: HTMLDivElement;
  let previousSaveError: SaveValidationTarget | undefined;
  let revealingSaveError = false;

  async function showNextSaveError() {
    if (!active || revealingSaveError) return;
    const target = nextSaveValidationTarget(store.saveValidationTargets(), previousSaveError);
    if (!target) return;

    revealingSaveError = true;
    try {
      if (store.searchActive) {
        if (target.field === "rule") store.forceVisibleRule(target.panelId, target.ruleId);
        else store.forceVisibleGroup(target.panelId);
        store.performSearch();
      }
      if (target.field === "rule") store.open_state[target.panelId] = true;
      await tick();
      const index = store.data.findIndex((subscription) => subscription.id === target.panelId);
      const position = visibleIndices?.indexOf(index) ?? index;
      await list?.scrollToIndex(position, "nearest");
      if (!active) return;
      if (target.field === "rule") {
        await store.ruleScrollers.get(target.panelId)?.(target.ruleId);
      }
      if (!active) return;

      const panel = listElement.querySelector(
        `.subscription-panel[data-uuid="${CSS.escape(target.panelId)}"]`,
      );
      const selector =
        target.field === "rule"
          ? `.subscription-rule[data-uuid="${CSS.escape(target.ruleId)}"] [data-select-trigger]`
          : target.field === "priority"
            ? ".priority-trigger"
            : target.field === "url"
              ? ".subscription-url-input"
              : ".subscription-name";
      focusSaveValidationField(panel?.querySelector<HTMLElement>(selector));
      previousSaveError = target;
    } finally {
      revealingSaveError = false;
    }
  }

  const selection = new BulkSelection(store, (index) => store.deleteSubscription(index, true));

  let addSubscriptionModal = $state(false);

  function loadPreview(url: string, signal: AbortSignal, fetchInterface: string) {
    const query = new URLSearchParams({ url, summary: "true", fetchInterface });
    return fetcher.get<{ count: number; types: Record<string, number> }>(
      "/subscriptions/rules?" + query,
      { signal, silent: true },
    );
  }

  onMount(() => {
    void store.mount();
  });

  onDestroy(() => {
    unregisterTransfer();
    store.destroy();
  });
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<div class="subscriptions-page">
  <PageControls
    {active}
    actionsClass="subscription-controls-actions"
    controlsClass={navigation
      ? "subscription-controls collection-controls"
      : "subscription-controls"}
    addLabel={t("Add Subscription")}
    hasUnsavedChanges={store.hasUnsavedChanges}
    saveBusy={store.saving || (transfer.pending() && transfer.busy())}
    canSave={transfer.pending() ? transfer.canSave("subscriptions") : store.canSave}
    exportLabel={t("Export Config")}
    importLabel={t("Import Config")}
    onExport={() => void transfer.exportConfig()}
    onImport={(event) => void transfer.importConfig(event)}
    onAdd={() => (addSubscriptionModal = true)}
    onSave={() => {
      previousSaveError = undefined;
      return store.saveChanges();
    }}
    onSaveBlocked={store.hasValidationErrors ? showNextSaveError : undefined}
    saveButtonId="save-subscriptions"
    saveLabel={t("Save Changes")}
  >
    {#snippet search()}
      <CollectionNavigation {navigation}>
        {#snippet search()}<SubscriptionSearch />{/snippet}
      </CollectionNavigation>
    {/snippet}
  </PageControls>

  {#if store.fetchError}
    <Placeholder variant="error" minHeight="auto" subtitle={t("Check connection or try again")}>
      {t("Failed to load subscriptions")}
    </Placeholder>
  {:else if !store.dataLoaded}
    <Placeholder variant="loading" minHeight="auto">
      {t("Loading subscriptions...")}
    </Placeholder>
  {:else if store.noVisibleSubscriptions}
    <Placeholder variant="empty" minHeight="auto">
      {t("No matches found")}
    </Placeholder>
  {:else if store.isEmptyData}
    <Placeholder
      variant="empty"
      minHeight="auto"
      subtitle={t("Add a new subscription to get started")}
    >
      {t("No subscriptions yet")}
    </Placeholder>
  {/if}

  <div
    class="subscription-list"
    bind:this={listElement}
    class:visible={store.dataLoaded}
    style={store.dataLoaded ? "" : "display: none;"}
    oninput={store.markDataRevision}
    onchange={store.markDataRevision}
  >
    <VirtualList
      bind:this={list}
      count={visibleCount}
      getKey={(index) => store.data[subscriptionIndex(index)].id}
      estimateSize={estimateSubscription}
      {active}
      revision={visibleIndices ?? store.data}
      onmeasure={measurePanels}
    >
      {#snippet children(index)}
        {@const sub_index = subscriptionIndex(index)}
        {@const sub = store.data[sub_index]}

        <div class="subscription-wrapper">
          <div class="subscription-wrapper-inner">
            {#if sub_index === store.firstVisibleSubscriptionIndex}
              <div
                class="subscription-drop-slot subscription-drop-slot--top"
                aria-hidden="true"
                use:droppable={{
                  data: { group_index: sub_index, insert: "before" } as SubscriptionDropSlotData,
                  scope: "subscription",
                  canDrop: (source: SubscriptionDragData, target: SubscriptionDropSlotData) =>
                    source.group_index !== target.group_index,
                  dropEffect: "move",
                  onDrop: store.handleSubscriptionSlotDrop,
                }}
              ></div>
            {/if}

            <SelectionFrame {selection} item={sub}>
              <SubscriptionPanel
                subscription_index={sub_index}
                {active}
                {ruleEstimate}
                onmeasureRules={measureRules}
              />
            </SelectionFrame>

            <div
              class="subscription-drop-slot subscription-drop-slot--bottom"
              aria-hidden="true"
              use:droppable={{
                data: { group_index: sub_index, insert: "after" } as SubscriptionDropSlotData,
                scope: "subscription",
                canDrop: () => true,
                dropEffect: "move",
                onDrop: store.handleSubscriptionSlotDrop,
              }}
            ></div>
          </div>
        </div>
      {/snippet}
    </VirtualList>
  </div>
</div>

<AddSubscriptionDialog
  open={addSubscriptionModal}
  existingUrls={store.data.map((subscription) => subscription.url)}
  onclose={() => (addSubscriptionModal = false)}
  {FetchInterfaceSelect}
  {loadPreview}
  {RouteSelect}
  routeLabel={t("Route")}
  onadd={async (fields) => {
    await store.addSubscription(fields);
    await list?.scrollToIndex(0, "start");
  }}
/>

{#if selection.items.length}
  <BulkActions {selection} {RouteSelect} />
{/if}

<style>
  .subscription-list {
    min-height: 1px;
    opacity: 0;
  }

  .subscription-list.visible {
    opacity: 1;
  }

  .subscription-wrapper {
    position: relative;
    margin: 0;
    padding-bottom: 1rem;
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    transition: none;
  }

  .subscription-wrapper-inner {
    min-width: 0;
    min-height: 0;
    overflow: visible;
  }

  .subscription-wrapper:has(:global([data-select-trigger][data-state="open"])),
  .subscription-wrapper:has(:global([data-dropdown-menu-trigger][data-state="open"])) {
    z-index: 1;
  }

  .subscription-drop-slot {
    position: absolute;
    left: 0;
    right: 0;
    height: 1rem;
    pointer-events: none;
    background: color-mix(in oklab, var(--accent) 28%, transparent);
    box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--accent) 54%, transparent);
    opacity: 0;
  }

  .subscription-drop-slot--top {
    top: -1rem;
  }

  .subscription-drop-slot--bottom {
    bottom: 0;
  }

  :global(html[data-dnd-scope="subscription"]) .subscription-drop-slot {
    pointer-events: auto;
  }

  :global(html[data-dnd-scope="subscription"]) .subscription-drop-slot:global(.dragover) {
    opacity: 1;
  }
</style>
