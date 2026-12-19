<script lang="ts">
  import { Collapsible } from "bits-ui";
  import type { Snippet } from "svelte";

  import Button from "../../components/ui/Button.svelte";
  import DropdownMenu from "../../components/ui/DropdownMenu.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import Tooltip from "../../components/ui/Tooltip.svelte";
  import { t } from "../../data/locale.svelte";

  import {
    Add,
    Copy,
    Delete,
    Dots,
    Grip,
    GroupCollapse,
    GroupExpand,
    ImportList,
  } from "../../components/ui/icons";
  import { createDragPreview, draggable, droppable } from "../../lib/dnd";
  import { searchHighlights } from "./highlights";

  type Props = {
    group: { id: string; name: string; color?: string; enable: boolean; rules: readonly unknown[] };
    group_index: number;
    groupScope?: string;
    ruleScope?: string;
    open: boolean;
    toggleOpen: () => void;
    toggleLabel: string;
    highlight?: string;
    warning: boolean;
    selectionActive: boolean;
    selected: boolean;
    ontoggleSelection?: () => void;
    ondropRule: (groupIndex: number, ruleIndex: number) => void;
    onadd: () => void;
    onimport: () => void;
    oncopy: () => void;
    ondelete: () => void;
    destination?: Snippet;
    indicator: Snippet;
    extra?: Snippet;
    children: Snippet;
  };
  let {
    group,
    group_index,
    groupScope = "group",
    ruleScope = "rule",
    open,
    toggleOpen,
    toggleLabel,
    highlight,
    warning,
    selectionActive,
    selected,
    ontoggleSelection,
    ondropRule,
    onadd,
    onimport,
    oncopy,
    ondelete,
    destination,
    indicator,
    extra,
    children,
  }: Props = $props();
  let clientWidth = $state(Infinity);
  const groupNameHighlightParts = $derived(
    highlight ? searchHighlights(group.name, highlight) : undefined,
  );
</script>

<svelte:window bind:innerWidth={clientWidth} />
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
  <Collapsible.Root {open} onOpenChange={toggleOpen}>
    <div
      class="group-header"
      data-group-index={group_index}
      use:droppable={{
        data: { rule_id: "", rule_index: 0, group_id: group.id, group_index },
        scope: ruleScope,
        canDrop: (src) => src.group_id !== group.id || src.rule_index !== 0,
        onDrop: (source) => ondropRule(source.group_index, source.rule_index),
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
              class:search-text-hidden={!!groupNameHighlightParts}
              class:has-warning={warning}
              bind:value={group.name}
            />
            {#if groupNameHighlightParts}
              <div
                class="search-highlight-overlay group-name-search-overlay"
                class:has-warning={warning}
                aria-hidden="true"
              >
                {#each groupNameHighlightParts as part}
                  {#if part.matched}
                    <mark>{part.text}</mark>
                  {:else}
                    {part.text}
                  {/if}
                {/each}
              </div>
            {/if}
          </div>
          {@render indicator()}
        </div>
      </div>
      <div class="group-actions" class:no-destination={!destination}>
        {@render destination?.()}
        <Tooltip value={t(group.enable ? "Disable Group" : "Enable Group")}>
          <Switch class="enable-group" bind:checked={group.enable} />
        </Tooltip>

        {#if clientWidth > 668}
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

        <Tooltip value={toggleLabel}>
          <Collapsible.Trigger>
            {#if open}
              <GroupCollapse size={20} />
            {:else}
              <GroupExpand size={20} />
            {/if}
          </Collapsible.Trigger>
        </Tooltip>
      </div>
      {@render extra?.()}
    </div>
    {@render children()}
  </Collapsible.Root>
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

    &.has-warning {
      padding-right: 2.2rem;
    }

    &:focus-visible {
      outline: none;
      border-bottom: 1px solid var(--accent);
    }
  }

  .group-name-wrap {
    display: flex;
    position: relative;
    align-items: center;
    margin-left: 0.4rem;
    min-width: 0;
    flex: 1 1 auto;
  }

  .group-name-wrap :global([data-dropdown-menu-trigger]),
  .group-name-wrap :global(.group-invalid-indicator) {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    z-index: 2;
  }

  .group-name-field {
    position: relative;
    width: 100%;
    min-width: 0;
    flex: 1 1 auto;
  }

  .search-highlight-overlay {
    position: absolute;
    inset: 0;
    width: 100%;
    pointer-events: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: pre;
    color: var(--text);
    padding: 0;
    margin: 0;
    box-sizing: border-box;
  }

  .search-highlight-overlay.has-warning {
    padding-right: 2.2rem;
  }

  .group-name-search-overlay {
    transform: translateY(0.1rem);
    font: 600 1.3rem var(--font);
  }

  .search-highlight-overlay mark {
    background: color-mix(in oklab, var(--yellow) 34%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in oklab, var(--yellow) 62%, transparent),
      0 1px 0 color-mix(in oklab, var(--yellow) 30%, transparent);
    color: inherit;
    border-radius: 0.22rem;
  }

  .group-name.search-text-hidden {
    color: transparent;
    -webkit-text-fill-color: transparent;
    caret-color: var(--text);
  }

  .group-name.search-text-hidden:focus,
  .group-name.search-text-hidden:focus-visible {
    color: var(--text);
    -webkit-text-fill-color: var(--text);
  }

  .group-name:focus + .search-highlight-overlay,
  .group-name:focus-visible + .search-highlight-overlay {
    display: none;
  }

  .group-actions {
    & {
      display: flex;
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
