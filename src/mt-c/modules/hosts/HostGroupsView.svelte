<script lang="ts">
  import { getContext, setContext, tick, untrack, type Snippet } from "svelte";

  import "./host-rules.css";

  import PanelList from "../../../shared/components/layout/PanelList.svelte";
  import Button from "../../../shared/components/ui/Button.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import SearchField from "../../../shared/components/ui/SearchField.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import CollectionNavigation from "../../components/layout/CollectionNavigation.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import GroupPanel from "../groups/components/GroupPanel.svelte";
  import { GROUPS_STORE_CONTEXT, type GroupDropSlotData } from "../groups/groups.svelte";
  import type { HostGroupsStore } from "./hosts.svelte";
  import ImportHostsDialog from "./ImportHostsDialog.svelte";

  import { droppable } from "../../../shared/lib/dnd";
  import { copyRulePatternsToClipboard } from "../../../shared/utils/copy-rule-patterns";
  import { toast } from "../../../shared/utils/events";
  import { RULE_TYPES, type Rule } from "../../types";
  import { randomId } from "../../utils/defaults";
  import { ipAddressColumnWidth } from "../../utils/ip-address-column";
  import { CONFIG_TRANSFER_CONTEXT, type ConfigTransferControls } from "../config-transfer/context";
  import {
    hostGroupValidationError,
    hostRuleKey,
    HostsDataError,
    isHostRuleType,
    makeHostRule,
    normalizeHostPattern,
    serializeHostRules,
    validHostIPv4,
    validHostIPv6,
    validHostRulePattern,
    type HostGroupImport,
  } from "./hosts-data";

  let {
    active,
    store,
    navigation,
  }: { active: boolean; store: HostGroupsStore; navigation: Snippet } = $props();
  setContext(
    GROUPS_STORE_CONTEXT,
    untrack(() => store),
  );
  const transfer = getContext<ConfigTransferControls>(CONFIG_TRANSFER_CONTEXT);
  const types = RULE_TYPES.filter(({ value }) => isHostRuleType(value));
  let list: PanelList;
  let root: HTMLDivElement;
  let importingGroupId = $state<string>();
  const importingGroup = $derived(store.hostGroups.find((group) => group.id === importingGroupId));

  untrack(() => {
    store.ensureGroupVisible = async (id) => {
      store.search.reveal(id);
      await list?.reveal(id);
    };
  });

  async function showError() {
    const group = store.hostGroups.find((item) => hostGroupValidationError(item));
    if (!group) return;
    if (store.search.active) {
      store.search.value = "";
      await tick();
    }
    await store.ensureGroupVisible?.(group.id);
    const rule = group.rules.find((item) => !store.isRuleValid(group.id, item));
    if (rule) {
      store.open_state[group.id] = true;
      await tick();
      await store.focus.lists.get(group.id)?.(rule.id);
    }
    await tick();
    const panel = root.querySelector<HTMLElement>(`.group[data-uuid="${group.id}"]`);
    const field = panel?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (field) {
      field.focus();
      field.scrollIntoView({ block: "nearest" });
    } else toast.error(t(hostGroupValidationError(group) ?? "Check group fields"));
  }

  async function save() {
    if (transfer.pending()) {
      await transfer.save("hosts");
      return;
    }
    if (store.canSaveHosts) await store.saveChanges();
    else if (store.hasUnsavedChanges) await showError();
  }

  function shortcut(event: KeyboardEvent) {
    if (
      !active ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.shiftKey ||
      !(event.ctrlKey || event.metaKey) ||
      event.key.toLowerCase() !== "s" ||
      document.querySelector('[data-dialog-content][data-state="open"]')
    )
      return;
    event.preventDefault();
    void save();
  }

  async function importRules(value: HostGroupImport, signal: AbortSignal) {
    const index = store.hostGroups.findIndex((group) => group.id === importingGroupId);
    if (index < 0) return;
    const group = store.hostGroups[index];
    const existing = new Set(group.rules.map(hostRuleKey));
    const rules = value.rules.filter((rule) => !existing.has(hostRuleKey(rule)));
    await store.addRulesToGroup(
      index,
      rules.map(({ rule, type, address, enable }) =>
        makeHostRule(rule, randomId(), type, address, enable),
      ),
      { signal },
    );
    if (rules.length) {
      const filled = group.rules.filter(
        (rule) => rule.name.trim() || normalizeHostPattern(rule.rule, rule.type),
      );
      if (filled.length !== group.rules.length) store.tracker.replaceArray(group.rules, filled);
    }
    store.open_state[group.id] = true;
    store.markDataRevision();
    toast.success(`${t("Imported rules")}: ${rules.length}`);
  }
  function copyRules(rules: Rule[]) {
    try {
      copyRulePatternsToClipboard([{ rule: serializeHostRules(rules) }]);
    } catch (error) {
      toast.error(t(error instanceof HostsDataError ? error.message : "Failed to copy"));
    }
  }

  function addressValid(rule: Rule) {
    return (
      (!rule.name.trim() && !normalizeHostPattern(rule.rule, rule.type)) ||
      validHostIPv4(rule.name) ||
      validHostIPv6(rule.name)
    );
  }

  function patternValid(rule: Rule) {
    return (
      (!rule.name.trim() && !normalizeHostPattern(rule.rule, rule.type)) ||
      validHostRulePattern(rule.rule, rule.type)
    );
  }
</script>

<svelte:window onkeydown={shortcut} />

<div bind:this={root}>
  <PageControls
    {active}
    controlsClass="collection-controls"
    addLabel={t("Add Group")}
    canAdd={store.dataLoaded && !store.fetchError && !store.saving && !transfer.busy()}
    onAdd={() => void store.addGroup()}
    canSave={transfer.pending() ? transfer.canSave("hosts") : store.canSaveHosts}
    hasUnsavedChanges={store.hasUnsavedChanges || transfer.pending()}
    saveBusy={store.saving ||
      (store.hasUnsavedChanges && store.validationPending) ||
      (transfer.pending() && transfer.busy())}
    onSave={() => void save()}
    onSaveBlocked={store.validationError ? showError : undefined}
    saveButtonId="save-host-groups"
    saveLabel={t("Save Changes")}
    exportLabel={t("Export Config")}
    onExport={() => void transfer.exportConfig()}
    importLabel={t("Import Config")}
    onImport={(event) => void transfer.importConfig(event)}
  >
    {#snippet search()}
      <CollectionNavigation navigation={active ? navigation : undefined}>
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
      {#snippet actions()}<Button onclick={() => void store.load()}>{t("Retry")}</Button>{/snippet}
    </Placeholder>
  {:else if !store.dataLoaded}
    <Placeholder variant="loading" minHeight="auto">{t("Loading groups...")}</Placeholder>
  {:else if store.search.empty}
    <Placeholder variant="empty" minHeight="auto">{t("No matches found")}</Placeholder>
  {:else if store.isEmptyData}
    <Placeholder variant="empty" minHeight="auto" subtitle={t("Create a new group to get started")}
      >{t("No groups yet")}</Placeholder
    >
  {/if}

  <div
    class="group-list"
    oninput={store.markDataRevision}
    onchange={(event) => {
      if (!(event.target instanceof HTMLInputElement && event.target.type === "text"))
        store.markDataRevision();
    }}
  >
    <PanelList bind:this={list} {store} {active} kind="group" mobileRuleHeight={112}>
      {#snippet children(group_index, index)}
        {@const group = store.hostGroups[group_index]}
        <div class="group-wrapper">
          {#if index === 0}<div
              class="drop-slot top"
              aria-hidden="true"
              use:droppable={{
                data: { group_index, insert: "before" } as GroupDropSlotData,
                scope: "host-group",
                canDrop: store.canDropGroup,
                dropEffect: "move",
                onDrop: store.handleGroupSlotDrop,
              }}
            ></div>{/if}
          <GroupPanel
            {group_index}
            {active}
            showDestination={false}
            addressColumnWidth={(rules) => ipAddressColumnWidth(rules, (rule) => rule.name)}
            isAddressValid={addressValid}
            isRulePatternValid={patternValid}
            onCopyRules={copyRules}
            ruleTypes={types}
            groupScope="host-group"
            ruleScope="host-rule"
            onimport={() => (importingGroupId = group.id)}
          />
          <div
            class="drop-slot bottom"
            aria-hidden="true"
            use:droppable={{
              data: { group_index, insert: "after" } as GroupDropSlotData,
              scope: "host-group",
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

{#if importingGroup}
  <ImportHostsDialog
    open
    group={importingGroup}
    revision={store.dataRevision}
    onclose={() => (importingGroupId = undefined)}
    onimport={importRules}
  />
{/if}

<style>
  .group-list {
    min-height: 1px;
  }
  .group-wrapper {
    position: relative;
    padding-bottom: 1rem;
  }
  .drop-slot {
    position: absolute;
    inset-inline: 0;
    height: 1rem;
    pointer-events: none;
    opacity: 0;
  }
  .drop-slot.top {
    top: -0.75rem;
  }
  .drop-slot.bottom {
    bottom: 0;
  }
  :global(html.dnd-dragging) .drop-slot {
    pointer-events: auto;
  }
  .drop-slot:global([data-dnd-over="true"]) {
    background: color-mix(in oklab, var(--accent) 35%, transparent);
    opacity: 1;
  }
</style>
