<script lang="ts">
  import { getContext, onDestroy, onMount, setContext, tick, type Snippet } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import { BulkSelection } from "../../../shared/components/bulk/selection.svelte";
  import SelectionFrame from "../../../shared/components/bulk/SelectionFrame.svelte";
  import PanelList from "../../../shared/components/layout/PanelList.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import SearchField from "../../../shared/components/ui/SearchField.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import CollectionNavigation from "../../components/layout/CollectionNavigation.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import RouteSelect from "../../components/ui/RouteSelect.svelte";
  import GroupPanel from "./components/GroupPanel.svelte";
  import ImportRulesDialog from "./dialogs/ImportRulesDialog.svelte";
  import {
    GROUPS_STORE_CONTEXT,
    GroupsStore,
    type GroupDragData,
    type GroupDropSlotData,
  } from "./groups.svelte";

  import { droppable } from "../../../shared/lib/dnd";
  import { toast } from "../../../shared/utils/events";
  import { type Rule } from "../../types";
  import { CONFIG_TRANSFER_CONTEXT, type ConfigTransferControls } from "../config-transfer/context";
  import { saveValidation } from "../rules/save-validation";

  type Props = {
    navigation?: Snippet;
    active?: boolean;
    onRenderComplete?: () => void;
  };

  let { active = true, onRenderComplete, navigation }: Props = $props();

  const store = new GroupsStore({
    onRenderComplete: () => onRenderComplete?.(),
    isActive: () => active,
  });
  setContext(GROUPS_STORE_CONTEXT, store);
  const transfer = getContext<ConfigTransferControls>(CONFIG_TRANSFER_CONTEXT);
  const unregisterTransfer = transfer.registerGroups(store);

  let list: PanelList;
  store.ensureGroupVisible = async (id) => list?.reveal(id);

  let listElement: HTMLDivElement;
  const errors = saveValidation(
    store,
    async (id) => list?.reveal(id),
    () => (active ? listElement : undefined),
  );

  const selection = new BulkSelection(store, (index) => store.deleteGroup(index, true));

  let importRulesModal = $state<{ open: boolean; groupIndex: number | null }>({
    open: false,
    groupIndex: null,
  });

  let isImportingRules = $state(false);
  let pendingToast = $state<string | null>(null);

  function openImportRulesModal(groupIndex: number) {
    importRulesModal = { open: true, groupIndex };
  }

  function closeImportRulesModal() {
    importRulesModal = { open: false, groupIndex: null };
  }

  async function handleImportRules(group_index: number, rules: Rule[], signal: AbortSignal) {
    if (!rules.length) return;

    isImportingRules = true;
    await tick();
    try {
      await store.addRulesToGroup(group_index, rules, { signal });
      pendingToast = t("Imported rules: " + rules.length);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        console.error("Failed to import rules:", error);
        toast.error(t("Failed to import rules"));
      }
      throw error;
    } finally {
      isImportingRules = false;
    }
  }

  $effect(() => {
    const message = pendingToast;
    if (!message) return;
    if (isImportingRules) return;

    let cancelled = false;
    const fire = () => {
      if (cancelled) return;
      if (pendingToast !== message) return;
      toast.success(message);
      pendingToast = null;
    };

    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(fire);
    } else {
      setTimeout(fire, 0);
    }

    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    void store.mount();
  });

  onDestroy(() => {
    unregisterTransfer();
    store.destroy();
  });
</script>

<div class="groups-page">
  <PageControls
    {active}
    actionsClass="group-controls-actions"
    controlsClass={navigation ? "group-controls collection-controls" : "group-controls"}
    addLabel={t("Add Group")}
    hasUnsavedChanges={store.hasUnsavedChanges}
    saveBusy={store.saving ||
      (store.hasUnsavedChanges && store.validationPending) ||
      (transfer.pending() && transfer.busy())}
    canSave={transfer.pending() ? transfer.canSave("groups") : store.canSave}
    exportLabel={t("Export Config")}
    importLabel={t("Import Config")}
    onAdd={() => store.addGroup()}
    onExport={() => void transfer.exportConfig()}
    onImport={(event) => void transfer.importConfig(event)}
    onSave={() => {
      errors.reset();
      return store.saveChanges();
    }}
    onSaveBlocked={store.hasValidationErrors ? errors.showNext : undefined}
    saveButtonId="save-changes"
    saveLabel={t("Save Changes")}
  >
    {#snippet search()}
      <CollectionNavigation {navigation}>
        {#snippet search()}<SearchField
            expandable
            class="group-controls-search"
            bind:value={store.search.value}
            label={t("Search groups and rules...")}
          />{/snippet}
      </CollectionNavigation>
    {/snippet}
  </PageControls>

  {#if store.fetchError}
    <Placeholder variant="error" minHeight="auto" subtitle={t("Check connection or try again")}>
      {t("Failed to load groups")}
    </Placeholder>
  {:else if !store.dataLoaded}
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
    bind:this={listElement}
    class:visible={store.dataLoaded}
    oninput={store.markDataRevision}
    onchange={(event) => {
      // Text edits already validated on input. Their blur-time change occurs
      // between pointerdown and click on Save.
      if (!(event.target instanceof HTMLInputElement && event.target.type === "text"))
        store.markDataRevision();
    }}
  >
    <PanelList bind:this={list} {store} {active} kind="group">
      {#snippet children(group_index, position, last)}
        {@const group = store.data[group_index]}
        <div class="group-wrapper" class:last-group={last}>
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
              {active}
              selectionActive={selection.items.length > 0}
              selected={selection.ids.has(group.id)}
              ontoggleSelection={() => selection.toggle(group.id)}
              onimport={() => openImportRulesModal(group_index)}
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
  </div>
</div>

<ImportRulesDialog
  open={importRulesModal.open}
  group_index={importRulesModal.groupIndex}
  on:close={closeImportRulesModal}
  onImportRules={handleImportRules}
/>

{#if selection.items.length}
  <BulkActions {selection} {RouteSelect} />
{/if}

<style>
  .group-list {
    min-height: 1px;
    opacity: 0;
  }

  .group-list.visible {
    opacity: 1;
  }

  .group-wrapper {
    position: relative;
    padding-bottom: 1rem;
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

  .group-wrapper.last-group .group-drop-slot--bottom::before {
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
    bottom: 0;
  }

  :global(html[data-dnd-scope="group"]) .group-drop-slot {
    pointer-events: auto;
  }

  :global(html[data-dnd-scope="group"]) .group-drop-slot:global(.dragover) {
    opacity: 1;
  }
</style>
