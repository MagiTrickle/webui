<script lang="ts">
  import { getContext, type Snippet, tick, untrack } from "svelte";

  import RuleList from "../../../../shared/components/layout/RuleList.svelte";
  import EdgeNumberInput from "../../../../shared/components/ui/EdgeNumberInput.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import GroupFrame from "../../../../shared/modules/groups/GroupFrame.svelte";
  import RuleRow from "../../../../shared/modules/groups/RuleRow.svelte";
  import SearchHighlight from "../../../../shared/modules/groups/SearchHighlight.svelte";
  import RouteSelect from "../../../components/ui/RouteSelect.svelte";
  import { GROUPS_STORE_CONTEXT, type GroupsStore } from "../groups.svelte";

  import { ruleErrors } from "../../../../shared/modules/rule-errors";
  import { copyRulePatternsToClipboard } from "../../../../shared/utils/copy-rule-patterns";
  import type { Rule } from "../../../types";
  import { defaultRule } from "../../../utils/defaults";
  import { type SortField } from "../../../utils/rule-sorter";

  type Props = {
    destination?: Snippet;
    showDestination?: boolean;
    addressColumnWidth?: (rules: readonly Rule[]) => string;
    isAddressValid?: (rule: Rule) => boolean;
    isRulePatternValid?: (rule: Rule) => boolean;
    onCopyRules?: (rules: Rule[]) => void;
    ruleTypes?: { value: string; label: string }[];
    groupScope?: string;
    ruleScope?: string;
    group_index: number;
    onimport: () => void;
    active?: boolean;
    selectionActive?: boolean;
    selected?: boolean;
    ontoggleSelection?: () => void;
  };

  let {
    destination,
    showDestination = true,
    addressColumnWidth,
    isAddressValid,
    isRulePatternValid,
    onCopyRules,
    ruleTypes,
    groupScope = "group",
    ruleScope = "rule",
    group_index,
    onimport,
    active = true,
    selectionActive = false,
    selected = false,
    ontoggleSelection,
  }: Props = $props();

  const store = getContext<GroupsStore>(GROUPS_STORE_CONTEXT);
  if (!store) {
    throw new Error("GroupsStore context is missing");
  }

  let ruleList = $state<RuleList<Rule>>();
  const panelState = store.getPanelState(untrack(() => store.data[group_index].id));

  let group = $derived(store.data[group_index]);
  const addressWidth = $derived(group && addressColumnWidth?.(group.rules));

  function copyRulePatterns() {
    if (!group) return;
    if (onCopyRules) onCopyRules(group.rules);
    else copyRulePatternsToClipboard(group.rules);
  }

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

  $effect(() => {
    group?.rules.length;
    if (panelState.sortField === null) {
      panelState.initialOrderIds = null;
    }
  });
</script>

{#if group}
  {@const indices = store.search.indices(group)}
  {@const highlight = indices ? store.search.query : undefined}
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
    {selectionActive}
    {selected}
    {ontoggleSelection}
    highlight={indices === null ? store.search.query : undefined}
    {onimport}
    oncopy={copyRulePatterns}
    onadd={() => {
      store.addRuleToGroup(group_index, defaultRule(), true);
      store.open_state[group.id] = true;
    }}
    {groupScope}
    {ruleScope}
    {store}
    errors={store.invalidRulePanels.has(group.id) ? ruleErrors(store, group_index) : undefined}
    toggleLabel={t(store.open_state[group.id] ? "Collapse Group" : "Expand Group")}
    destination={showDestination ? routePicker : undefined}
  >
    {#snippet extra()}
      <EdgeNumberInput
        title={t("Group priority")}
        label={`${t("Group priority")}: ${group.name}`}
        bind:value={group.priority}
      />
    {/snippet}
    <div class:host-rules-scroll={!!addressWidth} style:--address-width={addressWidth}>
      <RuleList
        panelId={group.id}
        {active}
        kind="group"
        rules={group.rules}
        {indices}
        bind:this={ruleList}
        leading={addressWidth
          ? {
              label: t("IP address"),
              direction: panelState.sortField === "address" ? panelState.sortDirection : null,
              onSort: () => handleSort("address"),
            }
          : undefined}
        sortDirection={panelState.sortField === "pattern" ? panelState.sortDirection : null}
        onSortPattern={() => handleSort("pattern")}
      >
        {#snippet children(rule, originalIndex, index)}
          {#snippet address()}
            {@const invalid = isAddressValid && !isAddressValid(rule)}
            <div class="name">
              <div class="label">{t("IP address")}</div>
              <div class="search-highlight-field">
                <input
                  type="text"
                  placeholder={t("IPv4 or IPv6")}
                  aria-label={t("IP address")}
                  aria-invalid={invalid}
                  title={invalid ? t("Enter a valid IPv4 or IPv6 address") : undefined}
                  spellcheck={false}
                  autocapitalize="off"
                  autocomplete="off"
                  class="table-input"
                  class:invalid
                  bind:value={rule.name}
                />
                {#if highlight}<SearchHighlight value={rule.name} query={highlight} />{/if}
              </div>
            </div>
          {/snippet}
          <RuleRow
            {store}
            {rule}
            group_id={group.id}
            {group_index}
            rule_index={originalIndex}
            style={index % 2 ? "" : "background-color: var(--bg-light)"}
            {ruleTypes}
            dragScope={ruleScope}
            invalid={isRulePatternValid
              ? !isRulePatternValid(rule)
              : !store.isRuleValid(group.id, rule)}
            {highlight}
            leading={addressWidth ? address : undefined}
          />
        {/snippet}
      </RuleList>
    </div>
  </GroupFrame>
{/if}

<style>
  :global(.group) {
    overflow: hidden;
  }
  :global(.group .group-header) {
    padding-right: 2rem;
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
  }
</style>
