<script lang="ts">
  import { getContext, onDestroy, onMount, setContext, tick, type Snippet } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import { BulkSelection } from "../../../shared/components/bulk/selection.svelte";
  import SelectionFrame from "../../../shared/components/bulk/SelectionFrame.svelte";
  import PanelList from "../../../shared/components/layout/PanelList.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import SearchField from "../../../shared/components/ui/SearchField.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import AddSubscriptionDialog from "../../../shared/modules/subscriptions/AddSubscriptionDialog.svelte";
  import CollectionNavigation from "../../components/layout/CollectionNavigation.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import RouteSelect from "../../components/ui/RouteSelect.svelte";
  import FetchInterfaceSelect from "./components/FetchInterfaceSelect.svelte";
  import SubscriptionPanel from "./components/SubscriptionPanel.svelte";
  import {
    SUBSCRIPTIONS_STORE_CONTEXT,
    SubscriptionsStore,
    type SubscriptionDragData,
    type SubscriptionDropSlotData,
  } from "./subscriptions.svelte";

  import { droppable } from "../../../shared/lib/dnd";
  import { fetcher } from "../../../shared/utils/fetcher";
  import { CONFIG_TRANSFER_CONTEXT, type ConfigTransferControls } from "../config-transfer/context";
  import { saveValidation } from "../rules/save-validation";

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

  let list: PanelList;
  let listElement: HTMLDivElement;
  const errors = saveValidation(
    store,
    async (id) => list?.reveal(id),
    () => (active ? listElement : undefined),
  );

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
      errors.reset();
      return store.saveChanges();
    }}
    onSaveBlocked={store.hasValidationErrors ? errors.showNext : undefined}
    saveButtonId="save-subscriptions"
    saveLabel={t("Save Changes")}
  >
    {#snippet search()}
      <CollectionNavigation {navigation}>
        {#snippet search()}<SearchField
            expandable
            class="subscription-controls-search"
            bind:value={store.search.value}
            label={t("Search subscriptions and rules...")}
          />{/snippet}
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
  {:else if store.search.empty}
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
    <PanelList bind:this={list} {store} {active} kind="subscription">
      {#snippet children(sub_index, position)}
        {@const sub = store.data[sub_index]}

        <div class="subscription-wrapper">
          <div class="subscription-wrapper-inner">
            {#if position === 0}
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
              <SubscriptionPanel subscription_index={sub_index} {active} />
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
    </PanelList>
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
    await list?.scrollToStart();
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
