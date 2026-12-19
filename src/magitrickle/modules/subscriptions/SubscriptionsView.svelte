<script lang="ts">
  import { onDestroy, onMount, setContext } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import { BulkSelection } from "../../../shared/components/bulk/selection.svelte";
  import SelectionFrame from "../../../shared/components/bulk/SelectionFrame.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import PageSearch from "../../components/layout/PageSearch.svelte";
  import InterfaceSelect from "../../components/ui/InterfaceSelect.svelte";
  import { navigation } from "../../data/navigation.svelte";
  import SubscriptionPanel from "./components/SubscriptionPanel.svelte";
  import AddSubscriptionDialog from "./dialogs/AddSubscriptionDialog.svelte";
  import {
    SUBSCRIPTIONS_STORE_CONTEXT,
    SubscriptionsStore,
    type SubscriptionDragData,
    type SubscriptionDropSlotData,
  } from "./subscriptions.svelte";

  import { droppable } from "../../../shared/lib/dnd";
  import type { SubscriptionRule } from "../../types";

  type Props = {
    onExport?: () => void;
    onImport?: (event: Event) => void;
    onRenderComplete?: () => void;
  };

  type AddSubscriptionEvent = {
    url: string;
    name: string;
    rules: SubscriptionRule[];
    interface: string;
    fetchInterface: string;
    interval: number;
  };

  let { onExport, onImport, onRenderComplete }: Props = $props();

  const store = new SubscriptionsStore({ onRenderComplete: () => onRenderComplete?.() });
  setContext(SUBSCRIPTIONS_STORE_CONTEXT, store);
  navigation.subscriptions = store;

  const selection = new BulkSelection(store, (index) => store.deleteSubscription(index, true));

  let addSubscriptionModal = $state(false);

  async function handleAdd(event: CustomEvent<AddSubscriptionEvent>) {
    await store.addSubscription(event.detail);
  }

  onMount(() => {
    void store.mount();
  });

  onDestroy(() => {
    if (navigation.subscriptions === store) navigation.subscriptions = null;
    store.destroy();
  });
</script>

<div class="subscriptions-page">
  <PageControls
    actionsClass="subscription-controls-actions"
    controlsClass="subscription-controls"
    addLabel={t("Add Subscription")}
    canSave={navigation.canSave}
    exportLabel={t("Export Config")}
    importLabel={t("Import Config")}
    onAdd={() => (addSubscriptionModal = true)}
    {onExport}
    {onImport}
    onSave={() => navigation.saveAll()}
    saveButtonId="save-subscriptions"
    saveLabel={navigation.saveLabel}
  >
    {#snippet search()}
      <PageSearch
        class="subscription-controls-search"
        placeholder={t("Search subscriptions and rules...")}
        bind:value={store.searchValue}
      />
    {/snippet}
  </PageControls>

  {#if store.fetchError}
    <Placeholder variant="error" minHeight="auto" subtitle={t("Check connection or try again")}>
      {t("Failed to load subscriptions")}
    </Placeholder>
  {:else if !store.isAllRendered}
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
    class:visible={store.isAllRendered}
    style={store.isAllRendered ? "" : "display: none;"}
    oninput={store.markDataRevision}
    onchange={store.markDataRevision}
  >
    {#each store.data.slice(0, store.renderSubscriptionsLimit) as sub, sub_index (sub.id)}
      {@const isVisible = !store.searchActive || store.visibilityMap.has(sub_index)}

      <div class="subscription-wrapper" class:is-hidden={!isVisible}>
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
          <SubscriptionPanel subscription_index={sub_index} />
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
    {/each}
  </div>
</div>

<AddSubscriptionDialog
  open={addSubscriptionModal}
  existingUrls={store.data.map((subscription) => subscription.url)}
  on:close={() => (addSubscriptionModal = false)}
  on:add={handleAdd}
/>

{#if selection.items.length}
  <BulkActions {selection} RouteSelect={InterfaceSelect} />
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
    margin: 1rem 0;
  }

  .subscription-wrapper.is-hidden {
    display: none;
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
    bottom: -1rem;
  }

  :global(html[data-dnd-scope="subscription"]) .subscription-drop-slot {
    pointer-events: auto;
  }

  :global(html[data-dnd-scope="subscription"]) .subscription-drop-slot:global(.dragover) {
    opacity: 1;
  }
</style>
