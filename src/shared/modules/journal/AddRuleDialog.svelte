<script lang="ts">
  import { untrack } from "svelte";

  import Button from "../../components/ui/Button.svelte";
  import FormField from "../../components/ui/FormField.svelte";
  import GenericDialog from "../../components/ui/GenericDialog.svelte";
  import Select from "../../components/ui/Select.svelte";
  import { t } from "../../data/locale.svelte";
  import { persistedState } from "../../utils/persisted-state.svelte";

  import { SelectOpen } from "../../components/ui/icons";
  import { RULE_TYPES } from "../../types";
  import { toast } from "../../utils/events";
  import { VALIDATOR_MAP } from "../../utils/rule-validators";
  import type { JournalRules, RuleSource } from "./data";
  import { domainOf, domainSuggestions, patternFor } from "./suggestions";

  import "../groups/rule-dialog.css";

  type Props = {
    entry: RuleSource | null;
    rules: JournalRules;
    onclose: () => void;
  };

  let { entry, rules, onclose }: Props = $props();

  const ruleTypes = RULE_TYPES.filter(({ value }) =>
    ["namespace", "wildcard", "domain"].includes(value),
  );
  let submitting = $state(false);
  const lastGroup = persistedState<string>("journal_last_group", "");

  let groupId = $state("");
  let ruleType = $state("namespace");
  let pattern = $state("");
  let triedSubmit = $state(false);

  let groups = $derived(rules.groups);
  const groupOptions = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const group of groups) counts.set(group.name, (counts.get(group.name) ?? 0) + 1);
    return groups.map((group) => ({
      value: group.id,
      label: group.name || group.id,
      description:
        group.name && counts.get(group.name) !== 1
          ? group.profile || group.interface || group.id
          : undefined,
    }));
  });
  let suggestions = $derived(
    entry ? domainSuggestions([entry.name, ...(entry.aliases ?? [])]) : [],
  );
  const patternOptions = $derived(
    suggestions.map((domain) => ({
      value: domain,
      label: patternFor(ruleType, domain),
    })),
  );
  let patternValid = $derived(
    pattern.length > 0 && (!VALIDATOR_MAP[ruleType] || VALIDATOR_MAP[ruleType](pattern)),
  );

  let selectedGroup = $derived(groups.find((group) => group.id === groupId));
  let winnerId = $derived(entry?.winnerId);
  // Groups apply in order and the last match wins: a rule added above the current winner stays overridden.
  let overriddenBy = $derived.by(() => {
    if (!winnerId || !selectedGroup || winnerId === groupId) return null;
    const selectedIndex = groups.findIndex((group) => group.id === groupId);
    const winnerIndex = groups.findIndex((group) => group.id === winnerId);
    return winnerIndex > selectedIndex ? groups[winnerIndex] : null;
  });

  $effect(() => {
    if (!entry) return;
    triedSubmit = false;
    ruleType = "namespace";
    pattern = entry.name;
    // Edits on the groups tab while the dialog is open must not reset the form.
    untrack(() => {
      groupId = groups.some((group) => group.id === lastGroup.current)
        ? lastGroup.current
        : (groups[0]?.id ?? "");
    });
  });

  function selectType(type: string) {
    pattern = patternFor(type, domainOf(ruleType, pattern));
    ruleType = type;
  }

  async function submit() {
    triedSubmit = true;
    if (submitting || rules.busy || !selectedGroup || !patternValid) return;
    const group = selectedGroup;
    submitting = true;
    try {
      await rules.add(
        groups.findIndex((item) => item.id === group.id),
        ruleType,
        pattern,
      );
      lastGroup.current = group.id;
      toast.success(
        `${t("Rule added to group")} «${group.name || group.id}». ${t("Don't forget to save changes")}`,
      );
      onclose();
    } finally {
      submitting = false;
    }
  }
</script>

<GenericDialog
  open={entry !== null}
  title={t("Add rule to group")}
  maxWidth={550}
  on:close={onclose}
  on:submit={submit}
>
  <div slot="body" class="rule-body">
    {#if !groups.length}
      <p class="note">{t("There are no groups yet. Create one on the Groups tab.")}</p>
    {:else}
      <FormField
        id="journal-rule-pattern"
        label={t("Pattern")}
        error={triedSubmit && !patternValid ? t("Invalid rule") : undefined}
      >
        <div class="pattern">
          <input
            id="journal-rule-pattern"
            class="form-control"
            placeholder={t("rule pattern...")}
            aria-describedby={triedSubmit && !patternValid
              ? "journal-rule-pattern-error"
              : undefined}
            class:invalid={triedSubmit && !patternValid}
            aria-invalid={triedSubmit && !patternValid}
            bind:value={pattern}
            autocomplete="off"
            spellcheck="false"
          />
          {#if patternOptions.length > 1}
            <Select
              bounded
              customAnchor="#journal-rule-pattern"
              options={patternOptions}
              selected={domainOf(ruleType, pattern)}
              onValueChange={(domain) => (pattern = patternFor(ruleType, domain))}
              ariaLabel={t("Suggested patterns")}
            >
              {#snippet trigger()}<SelectOpen size={16} />{/snippet}
            </Select>
          {/if}
        </div>
      </FormField>
      {#if selectedGroup && !selectedGroup.enable}
        <p class="note warning" role="status">
          {t("This group is disabled: the rule will not route anything.")}
        </p>
      {/if}
      {#if overriddenBy}
        <p class="note warning" role="status">
          {t("The query also matches group")} «{overriddenBy.name || overriddenBy.id}», {t(
            "which is applied later and will still win.",
          )}
        </p>
      {/if}
    {/if}
  </div>

  <div slot="actions" class="rule-dialog-actions">
    {#if groups.length}
      <Select
        bounded
        compact
        class="group-picker"
        triggerId="journal-group"
        options={groupOptions}
        bind:selected={groupId}
        ariaLabel={t("Group")}
      />
      <Select
        triggerId="journal-type"
        options={ruleTypes}
        selected={ruleType}
        onValueChange={selectType}
        ariaLabel={t("Type")}
      />
      <Button
        type="submit"
        inactive={!selectedGroup || submitting || rules.busy}
        disabled={!selectedGroup || submitting || rules.busy}
      >
        {t("Add")}
      </Button>
    {/if}
  </div>
</GenericDialog>

<style>
  .rule-body :global(label) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .pattern {
    position: relative;
    min-width: 0;
  }
  .pattern input:not(:focus) {
    text-overflow: ellipsis;
  }
  .pattern:has(:global(.select-wrap)) input {
    padding-right: var(--control-height);
  }
  .pattern :global(.select-wrap) {
    position: absolute;
    top: 0;
    right: 0;
  }
  .pattern :global([data-select-trigger]) {
    width: var(--control-height);
    height: var(--control-height);
    justify-content: center;
    color: var(--text-2);
  }
  .pattern :global([data-select-trigger][data-state="open"] svg) {
    transform: rotate(180deg);
  }
  .pattern :global([data-select-content]) {
    width: var(--bits-select-anchor-width);
  }
  .rule-dialog-actions :global(button[type="submit"]) {
    margin-left: auto;
  }
  .note {
    margin: 0;
    font-size: var(--text-small);
    color: var(--text-2);
    overflow-wrap: anywhere;
  }
  .warning {
    margin-top: var(--space-2);
    max-height: 20dvh;
    overflow-y: auto;
    color: var(--yellow-bright);
  }
  @media (max-width: 479px) {
    .rule-dialog-actions {
      flex-wrap: wrap;
    }
    .rule-dialog-actions :global(.group-picker) {
      flex-basis: 100%;
    }
    .rule-dialog-actions :global(.group-picker [data-select-trigger]),
    .rule-dialog-actions :global(.group-picker .selected) {
      width: 100%;
      justify-content: space-between;
    }
  }
</style>
