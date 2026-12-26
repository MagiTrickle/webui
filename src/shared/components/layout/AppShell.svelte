<script lang="ts">
  import { Tabs } from "bits-ui";
  import type { Snippet } from "svelte";

  import { t } from "../../data/locale.svelte";
  import type { UpdatesStore } from "../../modules/updates/store.svelte";
  import UpdateControl from "../../modules/updates/UpdateControl.svelte";
  import Overlay from "../feedback/Overlay.svelte";
  import ScrollToTop from "../feedback/ScrollToTop.svelte";
  import SnowField from "../feedback/SnowField.svelte";
  import AppHeader from "./AppHeader.svelte";
  import GroupTabs, { type GroupTabProps } from "./GroupTabs.svelte";
  import { initPageControlsMotion } from "./page-controls-motion.svelte";

  import type { AppTabs } from "./app-tabs";

  type Props = {
    tabs: AppTabs;
    active?: boolean;
    updatesStore: UpdatesStore;
    scrollLabel: string;
    onScrollToTop?: () => void;
    groups: Snippet<[GroupTabProps]>;
    subscriptions: Snippet<[GroupTabProps]>;
    hosts?: Snippet<[boolean]>;
    settings: Snippet<[boolean]>;
  };
  let {
    tabs,
    active = true,
    updatesStore,
    scrollLabel,
    onScrollToTop,
    groups,
    subscriptions,
    hosts,
    settings,
  }: Props = $props();

  initPageControlsMotion();
  let groupsReady = $state(false);
  let subscriptionsReady = $state(false);
</script>

<Overlay />
<ScrollToTop label={scrollLabel} onclick={onScrollToTop} />
{#if [11, 0, 1].includes(new Date().getMonth())}
  <SnowField visible={groupsReady && subscriptionsReady} />
{/if}

<main>
  <Tabs.Root bind:value={tabs.active.current} class="app-tabs">
    <AppHeader tabs={tabs.items}><UpdateControl store={updatesStore} /></AppHeader>

    <article>
      <Tabs.Content value="routing" class="app-tab-content">
        <GroupTabs
          label={t("Routing")}
          bind:selected={tabs.routing.current}
          active={active && tabs.active.current === "routing"}
          {groups}
          {subscriptions}
          onGroupsReady={() => (groupsReady = true)}
          onSubscriptionsReady={() => (subscriptionsReady = true)}
        />
      </Tabs.Content>
      {#if hosts}
        <Tabs.Content value="hosts" class="app-tab-content">
          {@render hosts(active && tabs.active.current === "hosts")}
        </Tabs.Content>
      {/if}
      <Tabs.Content value="settings" class="app-tab-content">
        {@render settings(active && tabs.active.current === "settings")}
      </Tabs.Content>
    </article>
  </Tabs.Root>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-bottom: 2rem;
    padding: 0.3rem;
  }

  :global(.app-tabs) {
    width: 100%;
    max-width: 1000px;
    display: flex;
    flex-direction: column;
  }

  article {
    width: 100%;
  }

  :global(.app-tab-content) {
    padding-top: 1rem;
    outline: none;
  }
</style>
