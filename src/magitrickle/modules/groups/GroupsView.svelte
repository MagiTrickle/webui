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
  import ImportRulesDialog from "../../../shared/modules/groups/ImportRulesDialog.svelte";
  import InterfaceSelect from "../../components/ui/InterfaceSelect.svelte";
  import { navigation } from "../../data/navigation.svelte";
  import GroupPanel from "./components/GroupPanel.svelte";
  import {
    GROUPS_STORE_CONTEXT,
    GroupsStore,
    type GroupDragData,
    type GroupDropSlotData,
  } from "./groups.svelte";

  import { droppable } from "../../../shared/lib/dnd";
  import { unnamedRule } from "../../../shared/modules/groups/rule-list-parser-client";

  type Props = GroupTabProps & {
    isImportingConfig?: boolean;
    onExport?: () => void;
    onImport?: (event: Event) => void;
  };

  let {
    active,
    navigation: sectionTabs,
    isImportingConfig = false,
    onExport,
    onImport,
    onRenderComplete,
  }: Props = $props();

  const store = new GroupsStore({ onRenderComplete: () => onRenderComplete?.() });
  setContext(GROUPS_STORE_CONTEXT, store);
  navigation.groups = store;

  let panels = $state<PanelList>();
  store.revealPanel = async (id) => panels?.reveal(id);

  const selection = new BulkSelection(store, (index) => store.deleteGroup(index, true));

  let importGroupId = $state<string | null>(null);
  const ready = $derived(store.dataLoaded && !isImportingConfig);

  onMount(() => {
    void store.mount();
  });

  onDestroy(() => {
    store.revealPanel = undefined;
    if (navigation.groups === store) navigation.groups = null;
    store.destroy();
  });
</script>

<div class="groups-page">
  <PageControls
    {active}
    navigation={sectionTabs}
    actionsClass="group-controls-actions"
    controlsClass="group-controls"
    addLabel={t("Add Group")}
    canSave={navigation.canSave}
    hasUnsavedChanges={navigation.hasUnsavedChanges}
    saveBusy={navigation.isSaving}
    exportLabel={t("Export Config")}
    importLabel={t("Import Config")}
    onAdd={() => store.addGroup()}
    {onExport}
    {onImport}
    onSave={() => navigation.saveAll()}
    saveButtonId="save-changes"
    saveLabel={t("Save Changes")}
    saveBlockedLabel={navigation.saveLabel}
  >
    <SearchField
      expandable
      class="group-controls-search"
      label={t("Search groups and rules...")}
      bind:value={store.search.value}
    />
  </PageControls>

  {#if store.fetchError}
    <Placeholder variant="error" minHeight="auto" subtitle={t("Check connection or try again")}>
      {t("Failed to load groups")}
    </Placeholder>
  {:else if !ready}
    <Placeholder variant="loading" minHeight="auto">
      {t("Loading groups...")}
    </Placeholder>
  {:else if store.search.empty}
    <Placeholder variant="empty" minHeight="auto">
      {t("No matches found")}
    </Placeholder>
  {:else if store.isEmptyData}
    <Placeholder variant="empty" minHeight="auto" subtitle={t("Create a new group to get started")}>
      {t("No groups yet")}
    </Placeholder>
  {/if}

  <div
    class="group-list"
    hidden={!ready}
    oninput={store.markDataRevision}
    onchange={store.markDataRevision}
  >
    {#if ready}
      <PanelList {store} {active} kind="group" bind:this={panels}>
        {#snippet children(group_index, position)}
          {@const group = store.data[group_index]}
          <div class="group-wrapper">
            {#if position === 0}
              <div
                class="group-drop-slot group-drop-slot--top"
                aria-hidden="true"
                use:droppable={{
                  data: { group_index, insert: "before" } as GroupDropSlotData,
                  scope: "group",
                  canDrop: (source: GroupDragData, target: GroupDropSlotData) =>
                    store.canDropGroup(source, target),
                  dropEffect: "move",
                  onDrop: store.handleGroupSlotDrop,
                }}
              ></div>
            {/if}

            <SelectionFrame {selection} item={group}>
              <GroupPanel
                {group_index}
                selectionActive={selection.items.length > 0}
                selected={selection.ids.has(group.id)}
                ontoggleSelection={() => selection.toggle(group.id)}
                onimport={() => (importGroupId = group.id)}
              />
            </SelectionFrame>

            <div
              class="group-drop-slot group-drop-slot--bottom"
              aria-hidden="true"
              use:droppable={{
                data: { group_index, insert: "after" } as GroupDropSlotData,
                scope: "group",
                canDrop: store.canDropGroup,
                dropEffect: "move",
                onDrop: store.handleGroupSlotDrop,
              }}
            ></div>
          </div>
        {/snippet}
      </PanelList>
    {/if}
  </div>
</div>

<ImportRulesDialog
  {store}
  groupId={importGroupId}
  createRule={unnamedRule}
  wildcardFirst
  autoFocus
  onclose={() => (importGroupId = null)}
/>

{#if selection.items.length}
  <BulkActions {selection} RouteSelect={InterfaceSelect} />
{/if}

<style>
  .group-list {
    min-height: 1px;
  }

  .group-wrapper {
    position: relative;
    margin: 0 0 1rem;
  }

  .group-drop-slot {
    position: absolute;
    left: 0;
    right: 0;
    height: 1rem;
    pointer-events: none;
    opacity: 0;
  }

  /* Fill the gap, including the space around the rounded card corners. */
  .group-drop-slot::before {
    content: "";
    position: absolute;
    inset: -0.5rem 0;
    pointer-events: none;
    background: color-mix(in oklab, var(--accent) 35%, transparent);
    mask:
      radial-gradient(circle at 100% 0, transparent 0.5rem, black calc(0.5rem + 0.5px)) top left /
        0.5rem 0.5rem,
      radial-gradient(circle at 0 0, transparent 0.5rem, black calc(0.5rem + 0.5px)) top right /
        0.5rem 0.5rem,
      radial-gradient(circle at 100% 100%, transparent 0.5rem, black calc(0.5rem + 0.5px)) bottom
        left / 0.5rem 0.5rem,
      radial-gradient(circle at 0 100%, transparent 0.5rem, black calc(0.5rem + 0.5px)) bottom
        right / 0.5rem 0.5rem,
      linear-gradient(black, black) center / 100% 1rem;
    mask-repeat: no-repeat;
  }

  .group-drop-slot--top::before {
    mask:
      radial-gradient(circle at 100% 100%, transparent 0.5rem, black calc(0.5rem + 0.5px)) bottom
        left / 0.5rem 0.5rem no-repeat,
      radial-gradient(circle at 0 100%, transparent 0.5rem, black calc(0.5rem + 0.5px)) bottom
        right / 0.5rem 0.5rem no-repeat,
      linear-gradient(black, black) center / 100% 1rem no-repeat;
  }

  .group-wrapper:not(:has(~ .group-wrapper:not(.is-hidden))) .group-drop-slot--bottom::before {
    mask:
      radial-gradient(circle at 100% 0, transparent 0.5rem, black calc(0.5rem + 0.5px)) top left /
        0.5rem 0.5rem no-repeat,
      radial-gradient(circle at 0 0, transparent 0.5rem, black calc(0.5rem + 0.5px)) top right /
        0.5rem 0.5rem no-repeat,
      linear-gradient(black, black) center / 100% 1rem no-repeat;
  }

  .group-list :global([data-droppable="rule"]) {
    position: relative;
  }

  .group-list :global([data-droppable="rule"].dragover)::after {
    content: "";
    position: absolute;
    inset-inline: 0.25rem;
    bottom: -1.5px;
    height: 3px;
    border-radius: 999px;
    background: var(--accent);
    z-index: 1;
    pointer-events: none;
  }

  .group-list :global([data-droppable="rule"][data-drop-edge="before"].dragover)::after {
    top: -1.5px;
    bottom: auto;
  }

  .group-drop-slot--top {
    top: -1rem;
  }

  .group-drop-slot--bottom {
    bottom: -1rem;
  }

  :global(html[data-dnd-scope="group"]) .group-drop-slot {
    pointer-events: auto;
  }

  :global(html[data-dnd-scope="group"]) .group-drop-slot:global(.dragover) {
    opacity: 1;
  }
</style>
