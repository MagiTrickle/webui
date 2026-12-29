<script lang="ts">
  import { getContext, untrack } from "svelte";

  import RuleList from "../../../../shared/components/layout/RuleList.svelte";
  import EdgeNumberInput from "../../../../shared/components/ui/EdgeNumberInput.svelte";
  import { t } from "../../../../shared/data/locale.svelte";
  import GroupFrame from "../../../../shared/modules/groups/GroupFrame.svelte";
  import RuleRow from "../../../../shared/modules/groups/RuleRow.svelte";
  import InterfaceSelect from "../../../components/ui/InterfaceSelect.svelte";
  import { GROUPS_STORE_CONTEXT, type GroupsStore } from "../groups.svelte";

  import { ruleErrors } from "../../../../shared/modules/rule-errors";
  import { copyRulePatternsToClipboard } from "../../../../shared/utils/copy-rule-patterns";
  import { isValidRule } from "../../../../shared/utils/rule-validators";
  import { RULE_TYPES } from "../../../types";
  import { defaultRule } from "../../../utils/defaults";

  type Props = {
    group_index: number;
    onimport: () => void;
    selectionActive?: boolean;
    selected?: boolean;
    ontoggleSelection?: () => void;
  };

  let {
    group_index,
    onimport,
    selectionActive = false,
    selected = false,
    ontoggleSelection,
  }: Props = $props();

  const store = getContext<GroupsStore>(GROUPS_STORE_CONTEXT);
  if (!store) {
    throw new Error("GroupsStore context is missing");
  }

  let group = $derived(store.data[group_index]);

  function copyRulePatterns() {
    if (group) copyRulePatternsToClipboard(group.rules);
  }

  const sorting = store.sortingFor(untrack(() => store.data[group_index]));

  function handleSortPattern() {
    if (!group) return;
    if (!sorting.initialOrderIds) {
      sorting.initialOrderIds = group.rules.map((rule) => rule.id);
    }

    if (sorting.sortDirection === "desc") {
      sorting.sortDirection = null;

      if (sorting.initialOrderIds) {
        store.restoreGroupRulesOrder(group_index, sorting.initialOrderIds);
      }
      return;
    }

    sorting.sortDirection = sorting.sortDirection === "asc" ? "desc" : "asc";
    store.sortGroupRules(group_index, sorting.sortDirection);
  }

  $effect(() => {
    group?.rules.length;
    if (sorting.sortDirection === null) {
      sorting.initialOrderIds = null;
    }
  });
</script>

{#if group}
  {@const indices = store.search.indices(group)}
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
    {store}
    errors={store.invalidRulePanels.has(group.id) ? ruleErrors(store, group_index) : undefined}
    toggleLabel={t(store.open_state[group.id] ? "Collapse" : "Expand")}
  >
    {#snippet destination()}
      <InterfaceSelect bind:interface={group.interface} />
    {/snippet}
    {#snippet extra()}
      <EdgeNumberInput
        title={t("Group priority")}
        label={`${t("Group priority")}: ${group.name}`}
        bind:value={group.priority}
      />
    {/snippet}
    <RuleList
      panelId={group.id}
      kind="group"
      rules={group.rules}
      {indices}
      sortDirection={sorting.sortDirection}
      onSortPattern={handleSortPattern}
    >
      {#snippet children(rule, originalIndex, i)}
        <RuleRow
          {store}
          {rule}
          group_id={group.id}
          {group_index}
          rule_index={originalIndex}
          ruleTypes={RULE_TYPES}
          style={i % 2 ? "" : "background-color: var(--bg-light)"}
          invalid={!isValidRule(rule)}
          highlight={indices ? store.search.query : undefined}
        />
      {/snippet}
    </RuleList>
  </GroupFrame>
{/if}

<style>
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
  }
</style>
