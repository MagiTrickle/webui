<script lang="ts">
  import type { Component } from "svelte";
  import { backOut, cubicIn } from "svelte/easing";
  import { fly } from "svelte/transition";

  import { t } from "../../data/locale.svelte";
  import Button from "../ui/Button.svelte";
  import Select from "../ui/Select.svelte";
  import type { BulkSelection } from "./selection.svelte";

  import { Check, Copy, Delete, SelectOpen, ToggleLeft, ToggleRight, X } from "../ui/icons";

  let {
    selection,
    RouteSelect,
  }: {
    selection: BulkSelection;
    RouteSelect: Component<{
      items: readonly { interface: string }[];
      disabled: boolean;
      ariaLabel: string;
      placeholder: string;
      triggerClass: string;
      onChange: (route: { interface: string }) => void;
    }>;
  } = $props();
  const currentEnabled = $derived(selection.enabled);
  let busy = $state(false);
  let panel: HTMLDivElement;
  let panelHeight = $state(0);

  // The fixed panel covers the end of the page: reserve room so the last item can scroll above it,
  // and keep keyboard-focused items clear of it (WCAG 2.4.11).
  $effect(() => {
    const bottom = parseFloat(getComputedStyle(panel).bottom) || 0;
    const reserved = `${panelHeight + bottom * 2}px`;
    document.body.style.paddingBottom = reserved;
    document.documentElement.style.scrollPaddingBottom = reserved;
    return () => {
      document.body.style.removeProperty("padding-bottom");
      document.documentElement.style.removeProperty("scroll-padding-bottom");
    };
  });

  function panelMotion(node: HTMLElement, { entering }: { entering: boolean }) {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bottom = parseFloat(getComputedStyle(node).bottom) || 0;
    return fly(node, {
      y: reducedMotion ? 0 : node.offsetHeight + bottom + 24,
      duration: reducedMotion ? 0 : entering ? 420 : 200,
      easing: entering ? backOut : cubicIn,
      opacity: 0,
    });
  }

  async function run(action: () => void | Promise<void>) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (
      event.key === "Escape" &&
      !event.defaultPrevented &&
      !busy &&
      !document.querySelector(
        '[data-select-content], [data-dropdown-menu-content], [data-popover-content], [role="dialog"]',
      )
    )
      selection.ids.clear();
  }}
/>

<div
  class="bulk-actions"
  bind:this={panel}
  bind:offsetHeight={panelHeight}
  role="region"
  aria-label={t("Bulk actions")}
  aria-busy={busy}
  in:panelMotion|global={{ entering: true }}
  out:panelMotion|global={{ entering: false }}
>
  <fieldset class="selection-controls" disabled={busy} aria-label={t("Selection")}>
    <div class="selection-count" role="status">
      <strong>
        <span class="count-placeholder" aria-hidden="true"
          >{"0".repeat(String(selection.store.data.length).length)} {t("selected")}</span
        >
        <span>{selection.items.length} {t("selected")}</span>
      </strong>
    </div>
    <Button class="bulk-button" onclick={() => selection.selectAll()}
      ><Check size={18} />{t("Select all")}</Button
    >
    <Button class="bulk-button" onclick={() => selection.ids.clear()}
      ><X size={18} />{t("Clear selection")}</Button
    >
  </fieldset>
  <fieldset class="item-actions" disabled={busy} aria-label={t("Actions for selected items")}>
    <RouteSelect
      items={selection.items}
      disabled={busy}
      triggerClass="bulk-button"
      ariaLabel={t("Interface")}
      placeholder={t("Interface")}
      onChange={(route) => selection.apply(route)}
    />
    <Select
      ariaLabel={t("State")}
      triggerClass="bulk-button"
      selected={currentEnabled === undefined ? "" : String(currentEnabled)}
      disabled={busy}
      options={[
        { value: "true", label: t("Enabled") },
        { value: "false", label: t("Disabled") },
      ]}
      onValueChange={(value) => selection.apply({ enable: value === "true" })}
    >
      {#snippet trigger()}
        {#if currentEnabled === false}<ToggleLeft size={18} />{:else}<ToggleRight size={18} />{/if}
        {currentEnabled === undefined ? t("State") : t(currentEnabled ? "Enabled" : "Disabled")}
        <SelectOpen size={16} />
      {/snippet}
    </Select>
    <Button
      class="bulk-button"
      aria-label={t("Copy to Clipboard")}
      onclick={() => run(() => selection.copy())}><Copy size={18} />{t("Copy")}</Button
    >
    <Button
      class="bulk-button delete"
      aria-label={t("Delete selected")}
      onclick={() => run(() => selection.deleteSelected())}
      ><Delete size={18} />{t("Delete")}</Button
    >
  </fieldset>
</div>

<style>
  .bulk-actions {
    position: fixed;
    bottom: max(1.25rem, env(safe-area-inset-bottom));
    left: 50%;
    translate: -50%;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 1rem;
    width: max-content;
    max-width: calc(100vw - 2rem);
    box-sizing: border-box;
    padding: 1rem;
    border: 1px solid var(--bg-light-extra);
    border-radius: 1.25rem;
    background: var(--bg-dark-extra);
    box-shadow: 0 12px 40px #0005;
    color: var(--text);
  }
  .selection-count {
    white-space: nowrap;
    padding-right: 0.5rem;
  }
  .selection-count strong {
    display: grid;
    font-variant-numeric: tabular-nums;
  }
  .selection-count strong > span {
    grid-area: 1 / 1;
  }
  .count-placeholder {
    visibility: hidden;
  }
  fieldset {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  .item-actions {
    border-left: 1px solid var(--bg-light-extra);
    padding-left: 1rem;
  }
  .bulk-actions :global(.bulk-button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    height: 2.75rem;
    padding: 0 0.7rem;
    box-sizing: border-box;
    border: 1px solid var(--bg-light-extra);
    border-radius: 0.5rem;
    background: var(--bg-light);
    color: var(--text);
    font: 400 1rem var(--font);
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.1s ease-in-out,
      color 0.1s ease-in-out,
      border-color 0.1s ease-in-out;
  }
  .bulk-actions :global(.bulk-button:hover:not(:disabled)),
  .bulk-actions :global(.bulk-button[data-state="open"]:not(:disabled)) {
    background: var(--bg-light-extra);
    color: var(--text);
  }
  .bulk-actions :global(.bulk-button:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .bulk-actions :global(.delete:hover:not(:disabled)) {
    color: var(--red);
    border-color: var(--red);
  }
  .bulk-actions :global(button:disabled) {
    opacity: 0.4;
    cursor: default;
  }
  @media (max-width: 1100px) {
    .bulk-actions {
      flex-direction: column;
      align-items: stretch;
      gap: 0.75rem;
    }
    .item-actions {
      border-left: 0;
      border-top: 1px solid var(--bg-light-extra);
      padding-left: 0;
      padding-top: 0.75rem;
    }
    .selection-count {
      margin-right: auto;
    }
  }
  @media (max-width: 600px) {
    .bulk-actions {
      width: calc(100vw - 1rem);
      max-width: none;
      padding: 0.75rem;
      bottom: max(0.5rem, env(safe-area-inset-bottom));
    }
    .selection-controls {
      flex-wrap: wrap;
    }
    .selection-count {
      width: 100%;
    }
    .item-actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .bulk-actions :global(.bulk-button) {
      white-space: normal;
      height: auto;
      min-height: 2.75rem;
    }
  }
</style>
