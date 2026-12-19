<script lang="ts">
  import { DropdownMenu as Menu } from "bits-ui";
  import { tick } from "svelte";

  import AlertIndicator from "../components/ui/AlertIndicator.svelte";
  import DropdownMenu from "../components/ui/DropdownMenu.svelte";
  import VirtualList from "../components/ui/VirtualList.svelte";
  import { t } from "../data/locale.svelte";

  import type { DuplicateConflict } from "./groups/duplicates";
  import { focusValidationField, type InvalidRule, type RuleErrors } from "./rule-errors";

  type Props = {
    title: string;
    errors?: RuleErrors;
    url?: HTMLInputElement;
    triggerClass: string;
    duplicates?: {
      items: () => DuplicateConflict[];
      highlighted: (id: string) => boolean;
      select: (groupId: string, ruleId: string) => void;
    };
  };
  let { title, errors, url, duplicates, triggerClass }: Props = $props();
  let scrollElement = $state<HTMLElement>();
  let selecting = false;
  const invalid = $derived(!!(errors || url));

  function select(item?: InvalidRule | DuplicateConflict) {
    selecting = true;
    if (!item) {
      void tick().then(() => focusValidationField(url));
    } else if ("index" in item) {
      errors?.select(item);
    } else {
      duplicates?.select(item.groupId, item.ruleId);
    }
  }

  function onCloseAutoFocus(event: Event) {
    if (selecting) event.preventDefault();
    selecting = false;
  }
</script>

<DropdownMenu
  label={invalid ? title : t("Show duplicate conflicts")}
  {triggerClass}
  {onCloseAutoFocus}
>
  {#snippet trigger()}
    <AlertIndicator tooltip={title} variant={invalid ? "error" : "warning"} />
  {/snippet}
  {#snippet content()}
    {@const items = errors?.items() ?? duplicates?.items() ?? []}
    <div class="rule-menu" class:group-duplicate-menu-list={!invalid} bind:this={scrollElement}>
      {#if url}
        <Menu.Item class="rule-menu-item" onSelect={() => select()}>
          <span class="type">{t("URL")}</span>
          <span class="pattern">{url.value || title}</span>
        </Menu.Item>
      {/if}
      {#if items.length}
        <VirtualList
          count={items.length}
          getKey={(index) => items[index].ruleId}
          estimateSize={invalid ? 40 : 62}
          {scrollElement}
        >
          {#snippet children(index)}
            {@const item = items[index]}
            <Menu.Item
              class={[
                "rule-menu-item",
                !invalid && "duplicate-conflict-button",
                duplicates?.highlighted(item.ruleId) && "active",
              ]
                .filter(Boolean)
                .join(" ")}
              onSelect={() => select(item)}
            >
              <div class="entry">
                <div class="title">
                  <span class="type">{item.ruleType}</span>
                  <span class="pattern" title={item.rulePattern}
                    >{item.rulePattern || t("rule pattern...")}</span
                  >
                </div>
                {#if "groupId" in item}
                  <span class="group-label">
                    <span class="dot" style:background={item.groupColor}></span>
                    <span class="pattern">{item.groupName.trim() || t("Unnamed group")}</span>
                  </span>
                {/if}
              </div>
              {#if "index" in item}
                <span class="number">#{item.index + 1}</span>
              {:else}
                <span class="count">x{item.totalRulesWithSameKey}</span>
              {/if}
            </Menu.Item>
          {/snippet}
        </VirtualList>
      {/if}
    </div>
  {/snippet}
</DropdownMenu>

<style>
  .rule-menu {
    --available: max(0px, calc(var(--bits-floating-available-width, 100vw - 20px) - 0.4rem - 2px));
    min-width: min(360px, var(--available));
    max-width: min(560px, var(--available));
    max-height: min(70vh, 460px, calc(var(--bits-floating-available-height, 100vh) - 1rem));
    overflow: auto;
    overscroll-behavior: contain;
  }

  .rule-menu :global(.rule-menu-item) {
    cursor: pointer;
    color: var(--text);
    gap: 0.5rem;
    padding: 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    font: 500 0.95rem var(--font);
  }

  .rule-menu :global(.rule-menu-item[data-highlighted]) {
    background: var(--bg-dark);
    border-color: var(--bg-light-extra);
    outline: none;
  }

  .entry,
  .pattern {
    min-width: 0;
    flex: 1;
  }
  .pattern {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .title,
  .group-label {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .type,
  .number {
    font-size: 0.8rem;
    color: var(--text-2);
  }
  .number {
    font-variant-numeric: tabular-nums;
  }
  .group-label {
    margin-top: 0.2rem;
    width: fit-content;
    max-width: 100%;
    font-size: 0.7rem;
    color: var(--text-2);
    background: var(--bg-light);
    border: 1px solid var(--bg-light-extra);
    padding: 0.1rem 0.3rem;
    border-radius: 0.25rem;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .rule-menu :global(.active),
  .count {
    background: color-mix(in oklab, var(--yellow) 16%, transparent);
    border: 1px solid color-mix(in oklab, var(--yellow) 45%, transparent);
  }
  .count {
    font-size: 0.74rem;
    line-height: 1;
    border-radius: 999px;
    padding: 0.24rem 0.38rem;
  }
</style>
