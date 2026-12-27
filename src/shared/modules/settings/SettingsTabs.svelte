<script lang="ts">
  import { Tabs } from "bits-ui";
  import type { Snippet } from "svelte";

  import SectionTabs from "../../components/ui/SectionTabs.svelte";
  import { t } from "../../data/locale.svelte";

  type Props = {
    active: boolean;
    onSave: () => void;
    selected: string;
    items: readonly { value: string; label: string }[];
    toolbar: Snippet<[Snippet]>;
    children: Snippet;
  };
  let { active, onSave, selected = $bindable(), items, toolbar, children }: Props = $props();
  let toolbarHeight = $state(0);

  function handleSaveShortcut(event: KeyboardEvent) {
    if (
      !active ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.shiftKey ||
      !(event.ctrlKey || event.metaKey) ||
      (event.code !== "KeyS" && event.key.toLowerCase() !== "s")
    )
      return;
    if (document.querySelector('[data-dialog-content][data-state="open"]')) return;
    event.preventDefault();
    onSave();
  }
</script>

<svelte:window onkeydown={handleSaveShortcut} />

{#snippet navigation()}
  <SectionTabs class="settings-tabs" label={t("Settings")} {items} />
{/snippet}

<Tabs.Root
  bind:value={selected}
  class="settings-page"
  style={`--sticky-offset: ${toolbarHeight}px`}
>
  <div class="settings-toolbar" bind:offsetHeight={toolbarHeight}>
    {@render toolbar(navigation)}
  </div>
  {@render children()}
</Tabs.Root>

<style>
  :global(.settings-page) {
    min-width: 0;
  }
  .settings-toolbar {
    container-type: inline-size;
    position: sticky;
    top: 0;
    z-index: 5;
    background: var(--bg-dark);
    border-bottom: 1px solid var(--bg-light-extra);
    padding-bottom: 0.45rem;
    --page-controls-background: var(--bg-dark);
  }
  .settings-toolbar :global(.settings-controls) {
    margin-bottom: 0;
  }
  @container (width < 46rem) {
    .settings-toolbar :global(.settings-tabs [data-tabs-trigger]) {
      padding-inline: var(--space-1);
    }
  }
  @container (width < 22rem) {
    .settings-toolbar :global(.settings-tabs) {
      column-gap: 0;
    }
    .settings-toolbar :global(.settings-tabs [data-tabs-trigger]) {
      font-size: var(--text-caption);
    }
  }
  :global(.settings-content[data-state="inactive"]) {
    display: none;
  }
  :global(.settings-content) {
    min-width: 0;
    padding-top: 1rem;
  }
</style>
