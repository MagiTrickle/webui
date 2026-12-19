<script lang="ts">
  import type { Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import Button from "../../components/ui/Button.svelte";
  import DropdownMenu from "../../components/ui/DropdownMenu.svelte";
  import PanelToggle from "../../components/ui/PanelToggle.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import Tooltip from "../../components/ui/Tooltip.svelte";
  import { t } from "../../data/locale.svelte";
  import RuleMenu from "../RuleMenu.svelte";
  import SearchHighlight from "./SearchHighlight.svelte";

  import { Add, Copy, Delete, Dots, Grip, ImportList } from "../../components/ui/icons";
  import { createDragPreview, draggable, droppable } from "../../lib/dnd";
  import type { RuleErrors } from "../rule-errors";
  import type { DuplicateIndex } from "./duplicates";

  type Props = {
    group: { id: string; name: string; color?: string; enable: boolean; rules: readonly unknown[] };
    group_index: number;
    groupScope?: string;
    ruleScope?: string;
    toggleLabel: string;
    highlight?: string;
    errors?: RuleErrors;
    store: {
      open_state: Record<string, boolean>;
      changeRuleIndex(from: number, index: number, to: number, target: number): void;
      deleteGroup(index: number): void;
      duplicates: { index: DuplicateIndex; select(groupId: string, ruleId: string): void };
      focus: { highlighted?: string };
    };
    selectionActive: boolean;
    selected: boolean;
    ontoggleSelection?: () => void;
    onadd: () => void;
    onimport: () => void;
    oncopy: () => void;
    destination?: Snippet;
    extra?: Snippet;
    children: Snippet;
  };
  let {
    group,
    group_index,
    groupScope = "group",
    ruleScope = "rule",
    toggleLabel,
    highlight,
    errors,
    store,
    selectionActive,
    selected,
    ontoggleSelection,
    onadd,
    onimport,
    oncopy,
    destination,
    extra,
    children,
  }: Props = $props();
  const contentId = $props.id();
  const open = $derived(!!store.open_state[group.id]);
  const ondelete = () => store.deleteGroup(group_index);
  const hasDuplicates = $derived(store.duplicates.index.groupIds.has(group.id));
</script>

<div
  class="group"
  role="listitem"
  data-uuid={group.id}
  use:draggable={{
    data: {
      group_id: group.id,
      group_index,
      name: group.name,
      color: group.color,
      count: group.rules.length,
    },
    scope: groupScope,
    handle: ".group-grip",
    effects: { effectAllowed: "move", dropEffect: "move" },
    dragImage: (node) =>
      createDragPreview({
        sourceEl: (node.querySelector(".group-header") ?? node) as HTMLElement,
        label: group.name || "group",
        gripSelector: ".group-grip",
        color: group.color || "",
        count: group.rules.length,
      }),
  }}
>
  <div
    class="group-header"
    data-group-index={group_index}
    use:droppable={{
      data: { rule_id: "", rule_index: 0, group_id: group.id, group_index },
      scope: ruleScope,
      canDrop: (src) => src.group_id !== group.id || src.rule_index !== 0,
      onDrop: (source) =>
        store.changeRuleIndex(source.group_index, source.rule_index, group_index, 0),
    }}
  >
    <div class="group-left">
      {#if selectionActive}
        <button
          class="group-color"
          style="background: {group.color}"
          type="button"
          aria-label={`${t("Toggle selection")}: ${group.name}`}
          aria-pressed={selected}
          title={t(selected ? "Deselect item" : "Select item")}
          onclick={ontoggleSelection}
        ></button>
      {:else}
        <label class="group-color" style="background: {group.color}">
          <input type="color" bind:value={group.color} />
        </label>
      {/if}

      <div class="group-grip" title={t("Drag Group")}>
        <Grip />
      </div>

      <div class="group-name-wrap">
        <div class="group-name-field">
          <input
            type="text"
            placeholder={t("group name...")}
            class="group-name"
            aria-invalid={!group.name.trim()}
            bind:value={group.name}
          />
          {#if highlight}<SearchHighlight value={group.name} query={highlight} heading />{/if}
        </div>
        {#if errors}
          <RuleMenu title={t("Invalid rules")} triggerClass="group-invalid-indicator" {errors} />
        {:else if hasDuplicates}
          <RuleMenu
            title={t("Duplicate rules")}
            triggerClass="group-duplicate-indicator"
            duplicates={{
              items: () => store.duplicates.index.forGroup(group.id),
              highlighted: (id) => store.focus.highlighted === id,
              select: (groupId, ruleId) => store.duplicates.select(groupId, ruleId),
            }}
          />
        {/if}
      </div>
    </div>
    <div class="group-actions" class:no-destination={!destination}>
      {@render destination?.()}
      <Switch
        tooltip={t(group.enable ? "Disable Group" : "Enable Group")}
        class="enable-group"
        bind:checked={group.enable}
      />

      {#if (innerWidth.current ?? Infinity) > 668}
        <Tooltip value={t("Delete Group")}>
          <Button small onclick={ondelete}>
            <Delete size={20} />
          </Button>
        </Tooltip>
        <Tooltip value={t("Add Rule")}>
          <Button small onclick={onadd}>
            <Add size={20} />
          </Button>
        </Tooltip>
        <Tooltip value={t("Import Rule List")}>
          <Button small onclick={onimport}>
            <ImportList size={20} />
          </Button>
        </Tooltip>
        <Tooltip value={t("Copy to Clipboard")}>
          <Button small onclick={oncopy}>
            <Copy size={20} />
          </Button>
        </Tooltip>
      {:else}
        <DropdownMenu>
          {#snippet trigger()}
            <Dots size={20} />
          {/snippet}
          {#snippet item1()}
            <Button general onclick={onadd}>
              <div class="dd-icon"><Add size={20} /></div>
              <div class="dd-label">{t("Add Rule")}</div>
            </Button>
          {/snippet}
          {#snippet item2()}
            <Button general onclick={onimport}>
              <div class="dd-icon"><ImportList size={20} /></div>
              <div class="dd-label">{t("Import Rule List")}</div>
            </Button>
          {/snippet}
          {#snippet item3()}
            <Button general onclick={oncopy}>
              <div class="dd-icon"><Copy size={20} /></div>
              <div class="dd-label">{t("Copy to Clipboard")}</div>
            </Button>
          {/snippet}
          {#snippet item4()}
            <Button general onclick={ondelete}>
              <div class="dd-icon"><Delete size={20} /></div>
              <div class="dd-label">{t("Delete Group")}</div>
            </Button>
          {/snippet}
        </DropdownMenu>
      {/if}

      <PanelToggle
        {open}
        label={toggleLabel}
        controls={contentId}
        onclick={() => (store.open_state[group.id] = !open)}
      />
    </div>
    {@render extra?.()}
  </div>
  <div id={contentId} class="rule-table" class:large={group.rules.length >= 10000} hidden={!open}>
    {#if open}{@render children()}{/if}
  </div>
</div>

<style>
  .group {
    & {
      background-color: var(--bg-medium);
      border-radius: 0.5rem;
      border: 1px solid var(--bg-light-extra);
      transition:
        transform 0.12s ease,
        opacity 0.12s ease,
        box-shadow 0.12s ease;
    }
  }

  .group-header {
    & {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem;
      border-radius: 0.5rem;
      background-color: var(--bg-light);
      position: relative;
    }
  }

  .group-left {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex: 1 1 auto;
    min-width: 0;
  }

  .group-color {
    & {
      display: inline-block;
      padding: 0;
      border: 0;
      width: 2rem;
      height: 100%;
      border-top-left-radius: calc(0.5rem - 1px);
      border-bottom-left-radius: calc(0.5rem - 1px);
      position: absolute;
      left: 0;
      top: 0;
      overflow: hidden;
      cursor: pointer;
    }

    & input {
      margin-left: 0.5rem;
    }

    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
  }

  .group-grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-left: 2.2rem;
    color: var(--text-2);
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-user-drag: none;
  }
  .group-grip:hover {
    color: var(--text);
  }

  .group-name {
    & {
      border: none;
      background-color: transparent;
      font-size: 1.3rem;
      font-weight: 600;
      font-family: var(--font);
      color: var(--text);
      border-bottom: 1px solid transparent;
      position: relative;
      top: 0.1rem;
      min-width: 0;
      width: 100%;
      box-sizing: border-box;
    }

    &:focus-visible {
      outline: none;
      border-bottom: 1px solid var(--accent);
    }
  }

  .group-name-wrap {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 2.2rem;
    margin-left: 0.4rem;
    min-width: 0;
    flex: 1;
  }

  .group-name-wrap :global([data-dropdown-menu-trigger]) {
    padding-block: 0;
  }

  .group-name-field {
    position: relative;
  }

  .group-actions {
    & {
      display: flex;
      min-height: 2.25rem;
      align-items: center;
      justify-content: center;
      gap: 0.2rem;
    }
    &:global([data-switch-root]) {
      margin: 0 0.3rem;
    }
  }

  input[type="color"] {
    -webkit-appearance: none;
    -moz-appearance: none;
    appearance: none;
    background: transparent;
    width: auto;
    height: 0;
    padding: 0;
    border: none;
    cursor: pointer;
  }

  @media (max-width: 700px) {
    .group-header {
      display: flex;
      flex-direction: column;
      align-items: start;
      justify-content: center;
      padding: 0.4rem 0.5rem;
    }

    .group-left {
      flex: none;
      width: 100%;
    }

    .group-name-wrap {
      width: calc(100% - 2rem);
      margin-left: 2rem;
    }

    .group-grip {
      display: none;
    }

    .group-actions {
      width: calc(100% - 2rem);
      justify-content: stretch;
      gap: 0.25rem;
      margin-left: 2rem;
    }
  }
</style>
