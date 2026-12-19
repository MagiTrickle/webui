<script lang="ts">
  import { createEventDispatcher, getContext, tick } from "svelte";

  import AlertIndicator from "../../../../shared/components/ui/AlertIndicator.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import GroupDuplicateMenu from "../../../../shared/modules/groups/GroupDuplicateMenu.svelte";
  import GroupFrame from "../../../../shared/modules/groups/GroupFrame.svelte";
  import RuleRow from "../../../../shared/modules/groups/RuleRow.svelte";
  import PagedRules, { pageForRule } from "../../../components/layout/PagedRules.svelte";
  import InterfaceSelect from "../../../components/ui/InterfaceSelect.svelte";
  import { GROUPS_STORE_CONTEXT, type GroupsStore } from "../groups.svelte";

  import { scrollToRule } from "../../../../shared/modules/groups/rule-motion";

  import "./rule-columns.css";

  import { copyRulePatternsToClipboard } from "../../../../shared/utils/copy-rule-patterns";
  import { isValidRule } from "../../../../shared/utils/rule-validators";
  import { defaultRule } from "../../../utils/defaults";
  import { type SortDirection } from "../../../utils/rule-sorter";

  type Props = {
    group_index: number;
    selectionActive?: boolean;
    selected?: boolean;
    ontoggleSelection?: () => void;
  };

  let {
    group_index,
    selectionActive = false,
    selected = false,
    ontoggleSelection,
  }: Props = $props();

  const store = getContext<GroupsStore>(GROUPS_STORE_CONTEXT);
  if (!store) {
    throw new Error("GroupsStore context is missing");
  }
  const dispatch = createEventDispatcher();

  let currentPage = $state(1);

  let group = $derived(store.data[group_index]);
  let searchActive = $derived(store.searchActive);
  let visibleRuleIndices = $derived(
    searchActive ? store.visibilityMap.get(group_index) : undefined,
  );
  let effectiveOpen = $derived(group ? (store.open_state[group.id] ?? false) : false);
  let duplicateConflicts = $derived(group ? store.getDuplicateConflictsForGroup(group.id) : []);
  let hasInvalidRules = $derived.by(() => {
    store.dataRevision;
    return group ? group.rules.some((rule) => !isValidRule(rule)) : false;
  });
  let hasWarnings = $derived(duplicateConflicts.length > 0 || hasInvalidRules);

  function toggleOpen() {
    if (!group) return;
    store.open_state[group.id] = !effectiveOpen;
  }

  function copyRulePatterns() {
    if (group) copyRulePatternsToClipboard(group.rules);
  }

  let reportedFinished = false;
  $effect(() => {
    if (searchActive) return;
    if (!reportedFinished && group) {
      reportedFinished = true;
      store.handleGroupFinished();
    }
  });

  let sortDirection = $state<SortDirection | null>(null);
  let initialOrderIds = $state<string[] | null>(null);

  function handleSortPattern() {
    if (!group) return;
    if (!initialOrderIds) {
      initialOrderIds = group.rules.map((rule) => rule.id);
    }

    if (sortDirection === "desc") {
      sortDirection = null;

      if (initialOrderIds) {
        store.restoreGroupRulesOrder(group_index, initialOrderIds);
      }
      return;
    }

    sortDirection = sortDirection === "asc" ? "desc" : "asc";
    store.sortGroupRules(group_index, sortDirection);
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
      const page = pageForRule(group.rules, visibleRuleIndices, request.ruleId);
      if (page) currentPage = page;
      store.open_state[group.id] = true;

      await tick();

      scrollToRule(
        `.rule[data-group-uuid="${group.id}"][data-uuid="${request.ruleId}"]`,
        `.group[data-uuid="${group.id}"]`,
      );

      store.consumeDuplicateRuleFocus(request.groupId, request.ruleId, request.nonce);
    })();
  });

  $effect(() => {
    group?.rules.length;
    if (sortDirection === null) {
      initialOrderIds = null;
    }
  });
</script>

{#if group}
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
    warning={hasWarnings}
    toggleLabel={t(effectiveOpen ? "Collapse" : "Expand")}
  >
    {#snippet destination()}
      <InterfaceSelect bind:interface={group.interface} />
    {/snippet}
    {#snippet indicator()}
      {#if hasInvalidRules}
        <div class="group-invalid-indicator">
          <AlertIndicator tooltip={t("Invalid rules")} />
        </div>
      {:else if duplicateConflicts.length > 0}
        <GroupDuplicateMenu
          title={t("Duplicate rules")}
          getConflicts={() => duplicateConflicts}
          isRuleHighlighted={store.isRuleHighlighted}
          onConflictClick={handleDuplicateConflictClick}
        />
      {/if}
    {/snippet}
    <PagedRules
      kind="group"
      rules={group.rules}
      indices={visibleRuleIndices}
      {searchActive}
      bind:currentPage
      {sortDirection}
      onSortPattern={handleSortPattern}
    >
      {#snippet children(rule, originalIndex, i)}
        {@const isPatternInvalid = !isValidRule(rule)}
        {@const isDuplicate = store.isRuleDuplicate(rule.id)}
        <RuleRow
          {store}
          {rule}
          group_id={group.id}
          {group_index}
          rule_index={originalIndex}
          style={i % 2 ? "" : "background-color: var(--bg-light)"}
          dragLabel={rule.rule}
          invalid={isPatternInvalid}
          highlight={store.searchMatchedRuleIds.has(rule.id) ? store.normalizedSearch : undefined}
        >
          {#snippet columns(grip, typeCell, pattern)}
            <div class="rule-index">
              {@render grip()}<span class="rule-number">{originalIndex + 1}</span>
            </div>
            <div class="pattern">
              <div class="label">{t("Pattern")}</div>
              <div class="pattern-field">
                {@render pattern()}
                <AlertIndicator
                  reserveSpace
                  tooltip={isPatternInvalid
                    ? t("Invalid rule")
                    : isDuplicate
                      ? t("Duplicate rule")
                      : ""}
                  variant={isPatternInvalid ? "error" : "warning"}
                  class={isPatternInvalid ? "rule-invalid-indicator" : "duplicate-indicator"}
                />
              </div>
            </div>
            {@render typeCell()}
          {/snippet}
        </RuleRow>
      {/snippet}
    </PagedRules>
  </GroupFrame>
{/if}

<style>
  @media (max-width: 700px) {
    :global(.group-actions > *:nth-child(1)) {
      margin-right: auto;
      width: 150px;
      min-width: 140px;
      flex: 1 1 auto;
    }

    :global(.group-actions > *:nth-child(2)) {
      margin-left: auto;
    }
  }
</style>
