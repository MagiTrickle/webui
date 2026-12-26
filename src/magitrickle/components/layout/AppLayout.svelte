<script lang="ts">
  import KeeneticPolicyView from "#magitrickle/keenetic";
  import { Tabs } from "bits-ui";
  import { tick } from "svelte";

  import Overlay from "../../../shared/components/feedback/Overlay.svelte";
  import ScrollToTop from "../../../shared/components/feedback/ScrollToTop.svelte";
  import SnowField from "../../../shared/components/feedback/SnowField.svelte";
  import AppHeader from "../../../shared/components/layout/AppHeader.svelte";
  import { initPageControlsMotion } from "../../../shared/components/layout/page-controls-motion.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import UpdateControl from "../../../shared/modules/updates/UpdateControl.svelte";
  import { navigation } from "../../data/navigation.svelte";
  import { updatesStore } from "../../data/updates.svelte";
  import ImportItems from "../../modules/groups/dialogs/ImportItems.svelte";
  import GroupsView from "../../modules/groups/GroupsView.svelte";
  import JournalView from "../../modules/journal/JournalView.svelte";
  import SubscriptionsView from "../../modules/subscriptions/SubscriptionsView.svelte";

  import { Journal, LayoutList, RSS, Settings } from "../../../shared/components/ui/icons";
  import { overlay, toast } from "../../../shared/utils/events";
  import { parseConfig, type Group, type Subscription } from "../../types";

  const APP_TITLE = import.meta.env.VITE_APP_TITLE;
  initPageControlsMotion();

  let isRenderCompleteGroups = $state(false);
  let isRenderCompleteSubscriptions = $state(false);
  let isRenderComplete = $derived(isRenderCompleteGroups && isRenderCompleteSubscriptions);

  let importConfigModal = $state<{ open: boolean; fileName: string }>({
    open: false,
    fileName: "",
  });
  let importedGroups = $state.raw<Group[]>([]);
  let importedSubscriptions = $state.raw<Subscription[]>([]);
  let isImportingConfig = $state(false);

  const tabs = [
    { value: "groups", label: "Groups", icon: LayoutList },
    { value: "subscriptions", label: "Subscriptions", icon: RSS, strokeWidth: 3 },
    { value: "journal", label: "Journal", icon: Journal },
    ...(import.meta.env.VITE_KEENETIC
      ? [{ value: "settings", label: "Settings", icon: Settings }]
      : []),
  ];

  $effect(() => {
    const label = tabs.find((tab) => tab.value === navigation.activeTab)?.label;
    document.title = label ? `${t(label)} — ${APP_TITLE}` : APP_TITLE;
    return () => {
      document.title = APP_TITLE;
    };
  });

  $effect(() => {
    if (typeof window === "undefined" || !navigation.hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  });

  function resetImportConfigModal() {
    importConfigModal = { open: false, fileName: "" };
    importedGroups = [];
    importedSubscriptions = [];
  }

  function exportConfig() {
    const payload = {
      ...(navigation.groups?.toConfigPayload() ?? { groups: [] }),
      subscriptions: navigation.subscriptions?.toConfigPayload() ?? [],
    };
    if (!payload.groups.length && !payload.subscriptions.length) {
      toast.warning(t("Empty config exported"));
    }
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "config.mtrickle";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function importConfig(event: Event) {
    const input = event?.currentTarget as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) {
      alert(t("Please select a CONFIG file to load."));
      return;
    }

    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      try {
        const { groups, subscriptions } = parseConfig(loadEvent.target?.result as string);
        if (!groups.length && !subscriptions.length) {
          toast.error(t("Invalid config file"));
          return;
        }
        importedGroups = groups;
        importedSubscriptions = subscriptions;
        importConfigModal = { open: true, fileName: file.name };
      } catch (error) {
        console.error("Error parsing CONFIG:", error);
        toast.error(t("Invalid config file"));
      }
    };
    reader.onerror = (loadEvent) => {
      console.error("Error reading file:", loadEvent.target?.error);
      toast.error(t("Invalid config file"));
    };

    reader.readAsText(file);
    input.value = "";
  }

  async function handleImportConfig(payload: {
    groups: Group[];
    subscriptions: Subscription[];
    replace: boolean;
  }) {
    if (!payload.groups.length && !payload.subscriptions.length) return;

    if (payload.groups.length) {
      isImportingConfig = true;
      await tick();
    }
    try {
      const groupsStore = navigation.groups;
      const subscriptionsStore = navigation.subscriptions;
      if (payload.groups.length && !groupsStore) throw new Error("Groups store is not ready");
      if (payload.subscriptions.length && !subscriptionsStore)
        throw new Error("Subscriptions store is not ready");

      const groups = payload.groups.length
        ? await groupsStore?.prepareImport(payload.groups, payload.replace)
        : undefined;
      if (payload.subscriptions.length) overlay.show(t("fetching subscriptions..."));
      try {
        const subscriptions = payload.subscriptions.length
          ? await subscriptionsStore?.prepareImport(payload.subscriptions, payload.replace)
          : undefined;
        // Subscription fetches may take time. Check both drafts before the
        // first synchronous commit so a stale import cannot replace one tab.
        if (
          (groups && groupsStore !== navigation.groups) ||
          (subscriptions && subscriptionsStore !== navigation.subscriptions)
        )
          throw new Error("Editors changed during import");
        groups?.validate();
        subscriptions?.validate();
        groups?.commit();
        subscriptions?.commit();
        if (subscriptions?.failed)
          toast.warning(t("Failed to fetch some subscriptions") + ": " + subscriptions.failed);
      } finally {
        if (payload.subscriptions.length) overlay.hide();
      }

      toast.success(
        `${t("Config imported")}: ${payload.groups.length + payload.subscriptions.length}`,
      );
      if (!payload.groups.length && payload.subscriptions.length) {
        navigation.activeTab = "subscriptions";
      } else if (payload.groups.length && !payload.subscriptions.length) {
        navigation.activeTab = "groups";
      }
    } catch (error) {
      console.error("Failed to import config:", error);
      if (!(error instanceof Error && error.message === "Unauthorized")) {
        toast.error(t("Failed to import config"));
      }
    } finally {
      isImportingConfig = false;
      resetImportConfigModal();
    }
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) {
      return;
    }
    if (document.querySelector('[data-dialog-content][data-state="open"]')) return;

    if (event.code === "KeyS" && ["groups", "subscriptions"].includes(navigation.activeTab)) {
      event.preventDefault();
      if (navigation.canSave) void navigation.saveAll();
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<Overlay />
<ScrollToTop label={t("Scroll to top")} />
{#if [11, 0, 1].includes(new Date().getMonth())}
  <SnowField visible={isRenderComplete} />
{/if}

<main>
  <Tabs.Root bind:value={navigation.activeTab}>
    <AppHeader {tabs}><UpdateControl store={updatesStore} /></AppHeader>

    <article>
      <Tabs.Content value="groups">
        <GroupsView
          {isImportingConfig}
          onExport={exportConfig}
          onImport={importConfig}
          onRenderComplete={() => (isRenderCompleteGroups = true)}
        />
      </Tabs.Content>
      <Tabs.Content value="subscriptions">
        <SubscriptionsView
          onExport={exportConfig}
          onImport={importConfig}
          onRenderComplete={() => (isRenderCompleteSubscriptions = true)}
        />
      </Tabs.Content>
      <Tabs.Content value="journal">
        <JournalView onExport={exportConfig} onImport={importConfig} />
      </Tabs.Content>
      {#if import.meta.env.VITE_KEENETIC}
        <Tabs.Content value="settings">
          {#if navigation.activeTab === "settings"}
            <KeeneticPolicyView />
          {/if}
        </Tabs.Content>
      {/if}
    </article>
  </Tabs.Root>
</main>

<ImportItems
  open={importConfigModal.open}
  groups={importedGroups}
  subscriptions={importedSubscriptions}
  fileName={importConfigModal.fileName}
  onclose={resetImportConfigModal}
  onimport={handleImportConfig}
/>

<style>
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-bottom: 2rem;
    padding: 0.3rem;
  }

  :global([data-tabs-root]) {
    width: 100%;
    max-width: 1000px;
    display: flex;
    flex-direction: column;
  }

  article {
    width: 100%;
  }

  :global([data-tabs-content]) {
    padding-top: 1rem;
    outline: none;
  }
</style>
