<script lang="ts">
  import type { Snippet } from "svelte";

  import Select from "../../components/ui/Select.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import { t } from "../../data/locale.svelte";
  import RulePattern from "../RulePattern.svelte";

  import { RULE_TYPES } from "../../types";

  import "../groups/rule-row.css";

  type Props = {
    rule: { id: string; type: string; rule: string; enable: boolean };
    rule_index: number;
    subscription_index: number;
    subscriptionId: string;
    pattern?: string;
    highlight?: string;
    invalid: boolean;
    focused?: boolean;
    onTypeChange: () => void;
    leading?: Snippet;
    typeCell?: Snippet;
    style: string;
  };

  let {
    rule,
    rule_index,
    subscription_index,
    subscriptionId,
    pattern,
    highlight,
    invalid,
    focused,
    onTypeChange,
    leading,
    typeCell,
    style,
  }: Props = $props();

  function handleTypeChange(value: string) {
    rule.type = value;
    onTypeChange();
  }
</script>

<div
  class="subscription-rule"
  data-index={rule_index}
  data-uuid={rule.id}
  data-subscription-uuid={subscriptionId}
  data-subscription-index={subscription_index}
  data-focused={focused || undefined}
  {style}
>
  <div class="subscription-rule-row rules-row">
    <div class="subscription-rule-number rule-number">{rule_index + 1}</div>
    {@render leading?.()}
    <div class="subscription-rule-pattern pattern">
      <div class="label">{t("Pattern")}</div>
      <RulePattern pattern={pattern ?? rule.rule} {invalid} {highlight} />
    </div>
    <div class="subscription-rule-type type">
      <div class="label">{t("Type")}</div>
      {#if typeCell}
        {@render typeCell()}
      {:else}
        <Select
          options={RULE_TYPES}
          bind:selected={rule.type}
          onValueChange={handleTypeChange}
          {invalid}
        />
      {/if}
    </div>
    <div class="subscription-rule-actions actions">
      <Switch
        tooltip={t(rule.enable ? "Disable Rule" : "Enable Rule")}
        bind:checked={rule.enable}
      />
    </div>
  </div>
</div>
