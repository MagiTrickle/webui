<script lang="ts">
  import { onDestroy, onMount, setContext } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import { BulkSelection } from "../../../shared/components/bulk/selection.svelte";
  import SelectionFrame from "../../../shared/components/bulk/SelectionFrame.svelte";
  import type { GroupTabProps } from "../../../shared/components/layout/GroupTabs.svelte";
  import PageControls from "../../../shared/components/layout/PageControls.svelte";
  import PanelList from "../../../shared/components/layout/PanelList.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import SearchField from "../../../shared/components/ui/SearchField.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import AddSubscriptionDialog from "../../../shared/modules/subscriptions/AddSubscriptionDialog.svelte";
  import InterfaceSelect from "../../components/ui/InterfaceSelect.svelte";
  import { navigation } from "../../data/navigation.svelte";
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
  import type { SubscriptionRule } from "../../types";

  type Props = GroupTabProps & {
    onExport?: () => void;
    onImport?: (event: Event) => void;
  };

  let { active, navigation: sectionTabs, onExport, onImport, onRenderComplete }: Props = $props();

  const store = new SubscriptionsStore({ onRenderComplete: () => onRenderComplete?.() });
  setContext(SUBSCRIPTIONS_STORE_CONTEXT, store);
  navigation.subscriptions = store;

  let panels: PanelList;
  store.revealPanel = (id) => panels.reveal(id);

  const selection = new BulkSelection(store, (index) => store.deleteSubscription(index, true));

  let addSubscriptionModal = $state(false);

  async function loadPreview(url: string, signal: AbortSignal, fetchInterface: string) {
    const query = new URLSearchParams({ url });
    if (fetchInterface) query.set("fetchInterface", fetchInterface);
    const { rules } = await fetcher.get<{ rules: SubscriptionRule[] }>(
      "/subscriptions/rules?" + query,
      { signal, silent: true },
    );
    const types: Record<string, number> = {};
    for (const rule of rules) types[rule.type] = (types[rule.type] ?? 0) + 1;
    return { count: rules.length, types, rules };
  }

  onMount(() => {
    void store.mount();
  });

  onDestroy(() => {
    store.revealPanel = undefined;
    if (navigation.subscriptions === store) navigation.subscriptions = null;
    store.destroy();
  });
</script>

<div class="subscriptions-page">
  <PageControls
    {active}
    navigation={sectionTabs}
    actionsClass="subscription-controls-actions"
    controlsClass="subscription-controls"
    addLabel={t("Add Subscription")}
    canSave={navigation.canSave}
    hasUnsavedChanges={navigation.hasUnsavedChanges}
    saveBusy={navigation.isSaving}
    exportLabel={t("Export Config")}
    importLabel={t("Import Config")}
    onAdd={() => (addSubscriptionModal = true)}
    {onExport}
    {onImport}
    onSave={() => navigation.saveAll()}
    saveButtonId="save-subscriptions"
    saveLabel={t("Save Changes")}
    saveBlockedLabel={navigation.saveLabel}
  >
    <SearchField
      expandable
      class="subscription-controls-search"
      label={t("Search subscriptions and rules...")}
      bind:value={store.search.value}
    />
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
    class:visible={store.dataLoaded}
    style={store.dataLoaded ? "" : "display: none;"}
    oninput={store.markDataRevision}
    onchange={store.markDataRevision}
  >
    <PanelList {store} {active} kind="subscription" bind:this={panels}>
      {#snippet children(sub_index, position)}
        {@const sub = store.data[sub_index]}
        <div class="subscription-wrapper">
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
  RouteSelect={InterfaceSelect}
  routeLabel={t("Interface")}
  onadd={(fields, { rules }) => store.addSubscription({ ...fields, rules })}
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
    margin: 0 0 1rem;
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
