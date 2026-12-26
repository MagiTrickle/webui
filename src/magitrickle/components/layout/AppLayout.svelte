<script lang="ts">
  import { tick } from "svelte";

  import AppShell from "../../../shared/components/layout/AppShell.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import { navigation } from "../../data/navigation.svelte";
  import { updatesStore } from "../../data/updates.svelte";
  import ImportItems from "../../modules/groups/dialogs/ImportItems.svelte";
  import GroupsView from "../../modules/groups/GroupsView.svelte";
  import SettingsPanel from "../../modules/settings/SettingsPanel.svelte";
  import SubscriptionsView from "../../modules/subscriptions/SubscriptionsView.svelte";

  import { overlay, toast } from "../../../shared/utils/events";
  import { parseConfig, type Group, type Subscription } from "../../types";

  const APP_TITLE = import.meta.env.VITE_APP_TITLE;
  const { tabs } = navigation;

  let importConfigModal = $state<{ open: boolean; fileName: string }>({
    open: false,
    fileName: "",
  });
  let importedGroups = $state.raw<Group[]>([]);
  let importedSubscriptions = $state.raw<Subscription[]>([]);
  let isImportingConfig = $state(false);

  $effect(() => {
    const label = tabs.items.find((tab) => tab.value === tabs.active.current)?.label;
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
        tabs.openRouting("subscriptions");
      } else if (payload.groups.length && !payload.subscriptions.length) {
        tabs.openRouting("groups");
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

    if (event.code === "KeyS" && tabs.active.current === "routing") {
      event.preventDefault();
      if (navigation.canSave) void navigation.saveAll();
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<AppShell {tabs} {updatesStore} scrollLabel={t("Scroll to top")}>
  {#snippet groups(props)}
    <GroupsView {...props} {isImportingConfig} onExport={exportConfig} onImport={importConfig} />
  {/snippet}
  {#snippet subscriptions(props)}
    <SubscriptionsView {...props} onExport={exportConfig} onImport={importConfig} />
  {/snippet}
  {#snippet settings(active)}
    <SettingsPanel {active} onExport={exportConfig} onImport={importConfig} />
  {/snippet}
</AppShell>

<ImportItems
  open={importConfigModal.open}
  groups={importedGroups}
  subscriptions={importedSubscriptions}
  fileName={importConfigModal.fileName}
  onclose={resetImportConfigModal}
  onimport={handleImportConfig}
/>
