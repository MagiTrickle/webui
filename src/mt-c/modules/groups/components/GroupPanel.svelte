<script lang="ts">
  import { Collapsible } from "bits-ui";
  import { createEventDispatcher, getContext, onMount, tick, untrack, type Snippet } from "svelte";

  import Tooltip from "../../../../shared/components/ui/Tooltip.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import GroupDuplicateMenu from "../../../../shared/modules/groups/GroupDuplicateMenu.svelte";
  import GroupFrame from "../../../../shared/modules/groups/GroupFrame.svelte";
  import RuleRow from "../../../../shared/modules/groups/RuleRow.svelte";
  import EdgeNumberInput from "../../../components/ui/EdgeNumberInput.svelte";
  import RouteSelect from "../../../components/ui/RouteSelect.svelte";
  import VirtualList from "../../../components/ui/VirtualList.svelte";
  import type { VirtualMeasurement } from "../../../lib/virtual/size-estimate.svelte";
  import {
    GROUPS_STORE_CONTEXT,
    RULE_SEARCH_MATCH_NAME,
    RULE_SEARCH_MATCH_PATTERN,
    type GroupsStore,
  } from "../groups.svelte";

  import { TriangleAlert } from "../../../../shared/components/ui/icons";

  import "./rule-columns.css";

  import { SortAsc, SortDesc, SortNeutral } from "../../../../shared/components/ui/icons";
  import { copyRulePatternsToClipboard } from "../../../../shared/utils/copy-rule-patterns";
  import type { Rule } from "../../../types";
  import { defaultRule } from "../../../utils/defaults";
  import { type SortDirection, type SortField } from "../../../utils/rule-sorter";

  type Props = {
    destination?: Snippet;
    showDestination?: boolean;
    ruleNameLabel?: string;
    ruleNamePlaceholder?: string;
    ruleNameColumnWidth?: (rules: readonly Rule[]) => string;
    isRuleNameValid?: (rule: Rule) => boolean;
    isRulePatternValid?: (rule: Rule) => boolean;
    onCopyRules?: (rules: Rule[]) => void;
    ruleTypes?: { value: string; label: string }[];
    groupScope?: string;
    ruleScope?: string;
    group_index: number;
    active?: boolean;
    ruleEstimate: number;
    onmeasureRules: (measurements: readonly VirtualMeasurement[]) => void;
    selectionActive?: boolean;
    selected?: boolean;
    ontoggleSelection?: () => void;
  };

  let {
    destination,
    showDestination = true,
    ruleNameLabel = "Name",
    ruleNamePlaceholder = "rule name...",
    ruleNameColumnWidth,
    isRuleNameValid,
    isRulePatternValid,
    onCopyRules,
    ruleTypes,
    groupScope = "group",
    ruleScope = "rule",
    group_index,
    active = true,
    ruleEstimate,
    onmeasureRules,
    selectionActive = false,
    selected = false,
    ontoggleSelection,
  }: Props = $props();

  const store = getContext<GroupsStore>(GROUPS_STORE_CONTEXT);
  if (!store) {
    throw new Error("GroupsStore context is missing");
  }
  const dispatch = createEventDispatcher();

  let ruleList = $state<VirtualList>();
  const panelState = store.getPanelState(untrack(() => store.data[group_index].id));
  onMount(() => {
    const groupId = store.data[group_index].id;
    store.ruleScrollers.set(groupId, async (ruleId) => {
      await tick();
      const index = findRulePosition(ruleId);
      if (index >= 0) await ruleList?.scrollToIndex(index, "center");
    });
    return () => {
      store.ruleScrollers.delete(groupId);
    };
  });

  let group = $derived(store.data[group_index]);
  const ruleNameMinWidth = $derived(group && ruleNameColumnWidth?.(group.rules));
  let searchActive = $derived(store.searchActive);
  let visibleRuleIndices = $derived(store.visibilityMap.get(group_index));
  let effectiveOpen = $derived(group ? (store.open_state[group.id] ?? false) : false);
  let hasDuplicateConflicts = $derived(group ? store.duplicateGroupIds.has(group.id) : false);

  function toggleOpen() {
    if (!group) return;
    store.open_state[group.id] = !effectiveOpen;
  }

  function copyRulePatterns() {
    if (!group) return;
    if (onCopyRules) onCopyRules(group.rules);
    else copyRulePatternsToClipboard(group.rules);
  }

  let totalRulesCount = $derived(
    searchActive && Array.isArray(visibleRuleIndices)
      ? visibleRuleIndices.length
      : (group?.rules.length ?? 0),
  );

  const originalIndexAt = (index: number) =>
    searchActive && Array.isArray(visibleRuleIndices) ? visibleRuleIndices[index] : index;

  function handleSort(field: SortField) {
    if (!group) return;
    if (!panelState.initialOrderIds) {
      panelState.initialOrderIds = group.rules.map((rule) => rule.id);
    }

    if (panelState.sortField === field && panelState.sortDirection === "desc") {
      panelState.sortField = null;
      panelState.sortDirection = "asc";

      if (panelState.initialOrderIds) {
        store.restoreGroupRulesOrder(group_index, panelState.initialOrderIds);
        void tick().then(() => ruleList?.refresh());
      }
      return;
    }

    if (panelState.sortField === field) {
      panelState.sortDirection = "desc";
    } else {
      panelState.sortField = field;
      panelState.sortDirection = "asc";
    }

    store.sortGroupRules(group_index, field, panelState.sortDirection);
    void tick().then(() => ruleList?.refresh());
  }

  function findRulePosition(ruleId: string) {
    if (!group) return -1;
    if (searchActive && Array.isArray(visibleRuleIndices)) {
      const visibleIndex = visibleRuleIndices.findIndex((idx) => group.rules[idx]?.id === ruleId);
      if (visibleIndex >= 0) return visibleIndex;
    }
    return group.rules.findIndex((rule) => rule.id === ruleId);
  }

  function handleDuplicateConflictClick(groupId: string, ruleId: string) {
    const highlighted = store.highlightRuleTemporarily(ruleId);
    if (!highlighted) return;
    store.requestDuplicateRuleFocus(groupId, ruleId);
  }

  $effect(() => {
    if (!group) return;
    const request = store.duplicateFocusRequest;
    if (!request || request.groupId !== group.id) return;

    void (async () => {
      const rulePosition = findRulePosition(request.ruleId);
      store.open_state[group.id] = true;

      await tick();
      if (rulePosition >= 0) await ruleList?.scrollToIndex(rulePosition, "center");
      await tick();

      if (typeof window !== "undefined") {
        requestAnimationFrame(() => {
          const row = document.querySelector<HTMLElement>(
            `.rule[data-group-uuid="${group.id}"][data-uuid="${request.ruleId}"]`,
          );
          if (row) {
            const rect = row.getBoundingClientRect();
            const inView = rect.top >= 0 && rect.bottom <= window.innerHeight;
            if (!inView) {
              row.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          } else {
            const targetGroup = document.querySelector<HTMLElement>(
              `.group[data-uuid="${group.id}"]`,
            );
            if (targetGroup) {
              const rect = targetGroup.getBoundingClientRect();
              const inView = rect.top >= 0 && rect.bottom <= window.innerHeight;
              if (!inView) {
                targetGroup.scrollIntoView({ behavior: "smooth", block: "center" });
              }
            }
          }
        });
      }

      store.consumeDuplicateRuleFocus(request.groupId, request.ruleId, request.nonce);
    })();
  });

  $effect(() => {
    group?.rules.length;
    if (panelState.sortField === null) {
      panelState.initialOrderIds = null;
    }
  });
</script>

{#if group}
  {#snippet routePicker()}
    {#if destination}
      {@render destination()}
    {:else}
      <RouteSelect bind:interface={group.interface} bind:profile={group.profile} />
    {/if}
  {/snippet}
  <GroupFrame
    {group}
    {group_index}
    open={effectiveOpen}
    {toggleOpen}
    {selectionActive}
    {selected}
    {ontoggleSelection}
    highlight={store.searchMatchedGroupIds.has(group.id) ? store.normalizedSearch : undefined}
    ondropRule={(from, index) => store.changeRuleIndex(from, index, group_index, 0)}
    onimport={() => dispatch("importRules")}
    oncopy={copyRulePatterns}
    ondelete={() => store.deleteGroup(group_index)}
    onadd={() => {
      store.addRuleToGroup(group_index, defaultRule(), true);
      store.open_state[group.id] = true;
    }}
    {groupScope}
    {ruleScope}
    warning={hasDuplicateConflicts}
    toggleLabel={t(effectiveOpen ? "Collapse Group" : "Expand Group")}
    destination={showDestination ? routePicker : undefined}
  >
    {#snippet extra()}
      <EdgeNumberInput
        title={t("Group priority")}
        label={`${t("Group priority")}: ${group.name}`}
        bind:value={group.priority}
      />
    {/snippet}
    {#snippet indicator()}
      {#if hasDuplicateConflicts}
        <GroupDuplicateMenu
          getConflicts={() => store.getDuplicateConflictsForGroup(group.id)}
          isRuleHighlighted={store.isRuleHighlighted}
          onConflictClick={handleDuplicateConflictClick}
          title={t("Contains duplicate rules")}
          fallback={t("Unnamed rule")}
        >
          {#snippet list(conflicts, scrollElement, row)}
            <VirtualList
              count={conflicts.length}
              getKey={(index) => conflicts[index].ruleId}
              estimateSize={70}
              {scrollElement}
            >
              {#snippet children(index)}
                <div class="duplicate-conflict-row">{@render row(conflicts[index])}</div>
              {/snippet}
            </VirtualList>
          {/snippet}
          {#snippet detail(conflict)}
            {#if conflict.ruleName.trim()}<span class="duplicate-conflict-rule-name"
                >{conflict.ruleName.trim()}</span
              >{/if}
          {/snippet}
        </GroupDuplicateMenu>
      {/if}
    {/snippet}
    <Collapsible.Content>
      {#snippet child({ props })}
        {#if effectiveOpen}
          <div
            {...props}
            class:wide-name-column={Boolean(ruleNameMinWidth)}
            style:--rule-name-min-width={ruleNameMinWidth}
          >
            {#if totalRulesCount > 0}
              <div class="group-rules-header">
                <div class="group-rules-header-column total">
                  #{totalRulesCount}
                </div>
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div class="group-rules-header-column clickable" onclick={() => handleSort("name")}>
                  {t(ruleNameLabel)}
                  <div class="sort-icon">
                    {#if panelState.sortField === "name" && panelState.sortDirection === "desc"}
                      <SortAsc size={16} />
                    {:else if panelState.sortField === "name"}
                      <SortDesc size={16} />
                    {:else}
                      <SortNeutral size={16} />
                    {/if}
                  </div>
                </div>
                <div class="group-rules-header-column">{t("Type")}</div>
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="group-rules-header-column clickable"
                  onclick={() => handleSort("pattern")}
                >
                  {t("Pattern")}
                  <div class="sort-icon">
                    {#if panelState.sortField === "pattern" && panelState.sortDirection === "desc"}
                      <SortAsc size={16} />
                    {:else if panelState.sortField === "pattern"}
                      <SortDesc size={16} />
                    {:else}
                      <SortNeutral size={16} />
                    {/if}
                  </div>
                </div>
                <div class="group-rules-header-column">{t("Enabled")}</div>
              </div>
            {/if}
            <div class="group-rules">
              {#if totalRulesCount > 0}
                <VirtualList
                  bind:this={ruleList}
                  recycle
                  count={totalRulesCount}
                  getKey={(index) => group.rules[originalIndexAt(index)].id}
                  estimateSize={ruleEstimate}
                  measurementKey={group.rules}
                  onmeasure={onmeasureRules}
                  active={active && effectiveOpen}
                  revision={visibleRuleIndices ?? group.rules}
                >
                  {#snippet children(index)}
                    {@const originalIndex = originalIndexAt(index)}
                    {@const rule = group.rules[originalIndex]}
                    {@const mask = store.searchRuleMatchMaskById.get(rule.id) ?? 0}
                    {@const isDuplicate = store.isRuleDuplicate(rule.id)}
                    <RuleRow
                      {store}
                      {rule}
                      group_id={group.id}
                      {group_index}
                      rule_index={originalIndex}
                      style={index % 2 ? "" : "background-color: var(--bg-light)"}
                      {ruleTypes}
                      dragScope={ruleScope}
                      dragLabel={rule.name}
                      invalid={isRulePatternValid
                        ? !isRulePatternValid(rule)
                        : !store.isRuleValid(group.id, rule)}
                      highlight={mask & RULE_SEARCH_MATCH_PATTERN
                        ? store.normalizedSearch
                        : undefined}
                    >
                      {#snippet columns(grip, typeCell, pattern)}
                        {@const nameInvalid = isRuleNameValid ? !isRuleNameValid(rule) : false}
                        {@const nameHighlightParts =
                          mask & RULE_SEARCH_MATCH_NAME
                            ? store.getSearchHighlightParts(rule.name ?? "", store.normalizedSearch)
                            : undefined}
                        {@render grip()}
                        <div class="name">
                          <div class="label">{t(ruleNameLabel)}</div>
                          <div class="search-highlight-field">
                            <input
                              type="text"
                              placeholder={t(ruleNamePlaceholder)}
                              aria-label={ruleNameLabel !== "Name" ? t(ruleNameLabel) : undefined}
                              aria-invalid={isRuleNameValid ? nameInvalid : undefined}
                              title={nameInvalid
                                ? t("Enter a valid IPv4 or IPv6 address")
                                : undefined}
                              spellcheck={isRuleNameValid ? false : undefined}
                              autocapitalize={isRuleNameValid ? "off" : undefined}
                              autocomplete={isRuleNameValid ? "off" : undefined}
                              class="table-input"
                              class:invalid={nameInvalid}
                              class:search-text-hidden={!!nameHighlightParts}
                              bind:value={rule.name}
                            />
                            {#if nameHighlightParts}
                              <div class="search-highlight-overlay" aria-hidden="true">
                                {#each nameHighlightParts as part}
                                  {#if part.matched}
                                    <mark>{part.text}</mark>
                                  {:else}
                                    {part.text}
                                  {/if}
                                {/each}
                              </div>
                            {/if}
                          </div>
                        </div>
                        {@render typeCell()}
                        <div class="pattern">
                          <div class="label">{t("Pattern")}</div>
                          {@render pattern()}
                        </div>
                      {/snippet}
                      {#snippet status()}
                        <div class="duplicate-indicator-slot" class:is-empty={!isDuplicate}>
                          {#if isDuplicate}
                            <Tooltip value={t("Duplicate rule")}>
                              <div class="duplicate-indicator">
                                <TriangleAlert size={18} />
                              </div>
                            </Tooltip>
                          {/if}
                        </div>
                      {/snippet}
                    </RuleRow>
                  {/snippet}
                </VirtualList>
              {/if}
            </div>
          </div>
        {:else}
          <!-- Keep the ARIA target without attaching Bits' measurement
                 observer or creating a nested rule list for closed panels. -->
          <div id={typeof props.id === "string" ? props.id : undefined} hidden></div>
        {/if}
      {/snippet}
    </Collapsible.Content>
  </GroupFrame>
{/if}

<style>
  .duplicate-conflict-row {
    padding-bottom: 0.1rem;
  }
  .duplicate-conflict-rule-name {
    font-size: 0.78rem;
    color: var(--text-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 1;
    min-width: 0;
  }

  :global(.group) {
    overflow: hidden;
  }
  :global(.group .group-header) {
    min-height: 2.25rem;
    padding-right: 2rem;
  }
  :global(.group .group-actions) {
    min-height: 2.25rem;
  }
  .group-rules-header {
    display: grid;
    grid-template-columns: 4rem 2.1fr 1fr 3fr 1fr;
    justify-content: center;
    align-items: center;

    font-size: 0.9rem;
    color: var(--text-2);
    padding-top: 0.6rem;
    padding-bottom: 0.2rem;
    border-bottom: 1px solid var(--bg-light-extra);
  }

  .wide-name-column {
    min-width: 0;
    max-width: 100%;
    overflow-x: auto;
    font-size: 1rem;
  }

  .wide-name-column .group-rules-header {
    box-sizing: border-box;
    font-size: 1rem;
    grid-template-columns: 2.5rem var(--rule-name-min-width) 7rem minmax(12rem, 1fr) 7.5rem;
    gap: 0.5rem;
    padding-inline: 0.1rem;
    min-width: calc(var(--rule-name-min-width) + 31.2rem);
  }

  .wide-name-column .group-rules-header-column {
    font-size: 0.9rem;
  }

  .wide-name-column .group-rules {
    min-width: calc(var(--rule-name-min-width) + 31.2rem);
  }

  .group-rules-header-column {
    & {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    &.total {
      justify-content: start;
      margin-left: 0.5rem;
    }

    &.total :global(svg) {
      position: relative;
      top: -1px;
    }
  }

  .clickable {
    cursor: pointer;
    user-select: none;
    transition: color 0.12s ease;
  }

  .clickable:hover {
    color: var(--text);
  }

  .sort-icon {
    margin-left: 0.4rem;
    display: flex;
    align-items: center;
    color: var(--text-2);
  }

  @media (max-width: 700px) {
    :global(.group-actions > *:nth-child(1)) {
      margin-right: auto;
      min-width: 100px;
      flex: 0 1 auto;
    }

    :global(.group-actions > *:nth-child(2)) {
      margin-left: auto;
    }

    :global(.group-actions.no-destination > *:nth-child(1)) {
      min-width: 0;
      flex: none;
    }

    .wide-name-column .group-rules-header,
    .wide-name-column .group-rules {
      min-width: calc(var(--rule-name-min-width) + 12rem);
    }

    .group-rules-header {
      height: 1px;
      & .group-rules-header-column {
        display: none;
      }
    }
  }
  .clickable {
    cursor: pointer;
    user-select: none;
    transition: color 0.12s ease;
  }
  .clickable:hover {
    color: var(--text);
  }

  .sort-icon {
    margin-left: 0.4rem;
    display: flex;
    align-items: center;
    color: var(--text-2);
  }
</style>
