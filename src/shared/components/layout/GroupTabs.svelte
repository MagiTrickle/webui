<script module lang="ts">
  import type { Snippet } from "svelte";

  export type GroupTabProps = {
    navigation: Snippet;
    active: boolean;
    onRenderComplete?: () => void;
  };
</script>

<script lang="ts">
  import { Tabs } from "bits-ui";
  import { tick } from "svelte";

  import { t } from "../../data/locale.svelte";
  import SectionTabs from "../ui/SectionTabs.svelte";

  type Props = {
    label: string;
    active: boolean;
    selected: string;
    contentClass?: string;
    groups: Snippet<[GroupTabProps]>;
    subscriptions: Snippet<[GroupTabProps]>;
    onGroupsReady?: () => void;
    onSubscriptionsReady?: () => void;
  };
  let {
    label,
    active,
    selected = $bindable(),
    contentClass,
    groups,
    subscriptions,
    onGroupsReady,
    onSubscriptionsReady,
  }: Props = $props();

  let root = $state<HTMLDivElement | null>(null);

  // Each editor owns its toolbar. Follow the focused tab when the toolbar changes.
  async function restoreTabFocus() {
    if (
      !document.activeElement?.matches("[data-tabs-trigger]") ||
      !root?.contains(document.activeElement)
    )
      return;
    await tick();
    root
      .querySelector<HTMLElement>('[data-tabs-trigger][aria-selected="true"]')
      ?.focus({ preventScroll: true });
  }

  const items = $derived([
    { value: "groups", label: t("Groups") },
    { value: "subscriptions", label: t("Subscriptions") },
  ]);
</script>

{#snippet navigation()}
  <SectionTabs {items} {label} />
{/snippet}

<Tabs.Root bind:ref={root} bind:value={selected} onValueChange={restoreTabFocus}>
  <Tabs.Content value="groups" class={contentClass}>
    {@render groups({
      navigation,
      active: active && selected === "groups",
      onRenderComplete: onGroupsReady,
    })}
  </Tabs.Content>
  <Tabs.Content value="subscriptions" class={contentClass}>
    {@render subscriptions({
      navigation,
      active: active && selected === "subscriptions",
      onRenderComplete: onSubscriptionsReady,
    })}
  </Tabs.Content>
</Tabs.Root>
