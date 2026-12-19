<script lang="ts">
  import type { Snippet } from "svelte";

  import Button from "../../components/ui/Button.svelte";
  import Select from "../../components/ui/Select.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import Tooltip from "../../components/ui/Tooltip.svelte";
  import { t } from "../../data/locale.svelte";
  import RulePattern from "../RulePattern.svelte";

  import { Delete, Grip } from "../../components/ui/icons";
  import { createDragPreview, dnd_state, draggable, droppable } from "../../lib/dnd";
  import { RULE_TYPES } from "../../types";
  import { searchHighlights } from "./highlights";

  import "./rule-row.css";

  type Props = {
    rule: { id: string; rule: string; type: string; enable: boolean };
    rule_index: number;
    group_id: string;
    group_index: number;
    store: {
      markDataRevision: () => void;
      deleteRuleFromGroup(group: number, index: number): void;
      changeRuleIndex(
        fromGroup: number,
        fromIndex: number,
        toGroup: number,
        toIndex: number,
        target: string,
        edge: "before" | "after",
      ): void;
      isRuleDuplicate: (id: string) => boolean;
      isRuleHighlighted: (id: string) => boolean;
    };
    invalid: boolean;
    highlight?: string;
    dragLabel: string;
    dragScope?: string;
    ruleTypes?: typeof RULE_TYPES;
    style: string;
    columns: Snippet<[Snippet, Snippet, Snippet]>;
  };
  let {
    rule,
    rule_index,
    group_id,
    group_index,
    store,
    invalid,
    highlight,
    dragLabel,
    dragScope = "rule",
    ruleTypes = RULE_TYPES,
    style,
    columns,
  }: Props = $props();
  const rule_id = $derived(rule.id);
  const patternHighlightParts = $derived(
    highlight ? searchHighlights(rule.rule, highlight) : undefined,
  );
  type DnDTransferData = {
    rule_id: string;
    group_id: string;
    rule_index: number;
    group_index: number;
    drop_position?: "before" | "after";
  };

  let dropEdge = $state<"before" | "after">("before");

  const dropData = $derived<DnDTransferData>({
    rule_id,
    group_id,
    rule_index,
    group_index,
    drop_position: dropEdge,
  });

  function updateDropIntent(event: DragEvent) {
    if (dnd_state.source_scope !== dragScope) return;
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const after = event.clientY - rect.top > rect.height / 2;
    dropEdge = after ? "after" : "before";
  }

  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  function resetDropIntent(delay = false) {
    clearTimeout(resetTimer);
    const reset = () => {
      dropEdge = "before";
    };
    if (delay) {
      resetTimer = setTimeout(reset, 0);
    } else {
      reset();
    }
  }

  $effect(() => {
    void rule_id;
    void group_id;
    dropEdge = "before";
    return () => clearTimeout(resetTimer);
  });

  function handlerDrop(source: DnDTransferData, target: DnDTransferData) {
    if (source.rule_id === target.rule_id && source.group_id === target.group_id) {
      return;
    }

    store.changeRuleIndex(
      source.group_index,
      source.rule_index,
      target.group_index,
      target.rule_index,
      target.rule_id,
      target.drop_position ?? (target.rule_id ? "before" : "after"),
    );
  }
</script>

{#snippet grip()}
  <div class="grip" data-index={rule_index} data-group-index={group_index} title={t("Drag Rule")}>
    <Grip />
  </div>
{/snippet}
{#snippet typeCell()}
  <div class="type">
    <div class="label">{t("Type")}</div>
    <Select options={ruleTypes} bind:selected={rule.type} onValueChange={store.markDataRevision} />
  </div>
{/snippet}
{#snippet pattern()}
  <RulePattern {invalid} duplicate={store.isRuleDuplicate(rule_id)}>
    <div class="search-highlight-field">
      <input
        type="text"
        placeholder={t("rule pattern...")}
        class="table-input pattern-input"
        class:search-text-hidden={!!patternHighlightParts}
        bind:value={rule.rule}
        class:invalid
        aria-invalid={invalid}
        oninput={store.markDataRevision}
      />
      {#if patternHighlightParts}
        <div class="search-highlight-overlay" aria-hidden="true">
          {#each patternHighlightParts as part}
            {#if part.matched}
              <mark>{part.text}</mark>
            {:else}
              {part.text}
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  </RulePattern>
{/snippet}
<div
  class="rule no-native-dnd"
  data-index={rule_index}
  data-group-index={group_index}
  data-uuid={rule_id}
  data-group-uuid={group_id}
  data-drop-edge={dropEdge}
  data-duplicate-highlighted={store.isRuleHighlighted(rule_id) ? "true" : undefined}
  {style}
  use:draggable={{
    data: { rule_id, rule_index, group_id, group_index } as DnDTransferData,
    scope: dragScope,
    handle: ".grip",
    effects: { effectAllowed: "move", dropEffect: "move" },
    dragImage: (node) =>
      createDragPreview({
        sourceEl: (node.querySelector(".rule-row") ?? node) as HTMLElement,
        label: dragLabel || "rule",
        gripSelector: ".grip",
        gripPosition: "start",
      }),
  }}
  use:droppable={{
    data: dropData,
    scope: dragScope,
    canDrop: (src, tgt) => src.rule_id !== tgt.rule_id || src.group_id !== tgt.group_id,
    dropEffect: "move",
    onDrop: handlerDrop,
  }}
>
  <div
    class="rule-row"
    role="presentation"
    ondragenter={updateDropIntent}
    ondragover={updateDropIntent}
    ondragleave={() => resetDropIntent()}
    ondrop={() => resetDropIntent(true)}
  >
    {@render columns(grip, typeCell, pattern)}
    <div class="actions">
      <Switch
        tooltip={t(rule.enable ? "Disable Rule" : "Enable Rule")}
        bind:checked={rule.enable}
      />
      <Tooltip value={t("Delete Rule")}>
        <Button
          small
          onclick={() => store.deleteRuleFromGroup(group_index, rule_index)}
          data-index={rule_index}
          data-group-index={group_index}
        >
          <Delete size={20} />
        </Button>
      </Tooltip>
    </div>
  </div>
</div>
