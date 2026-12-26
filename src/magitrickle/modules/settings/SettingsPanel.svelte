<script lang="ts">
  import KeeneticPolicyView from "#magitrickle/keenetic";
  import { Tabs } from "bits-ui";

  import PageControls from "../../../shared/components/layout/PageControls.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import { initSettingsSections } from "../../../shared/modules/settings/section-controls.svelte";
  import SettingsTabs from "../../../shared/modules/settings/SettingsTabs.svelte";
  import { persistedState } from "../../../shared/utils/persisted-state.svelte";
  import JournalView from "../journal/JournalView.svelte";

  type Props = {
    active: boolean;
    onExport: () => void;
    onImport: (event: Event) => void;
  };
  let { active, onExport, onImport }: Props = $props();

  const settings = initSettingsSections();
  const tabs = $derived([
    ...(import.meta.env.VITE_KEENETIC ? [{ value: "keenetic", label: "Keenetic" }] : []),
    { value: "dns", label: t("DNS queries") },
  ]);
  const lastSelected = persistedState(
    "settings_tab",
    import.meta.env.VITE_KEENETIC ? "keenetic" : "dns",
  );
  let selected = $state(
    import.meta.env.VITE_KEENETIC && lastSelected.current !== "dns" ? "keenetic" : "dns",
  );
  $effect(() => {
    lastSelected.current = selected;
  });
  const controls = $derived(
    settings.sections.find(({ element }) => element.id === selected)?.controls(),
  );

  function save() {
    if (active && controls?.canSave) void controls.onSave(() => {});
  }
</script>

<SettingsTabs {active} onSave={save} bind:selected items={tabs}>
  {#snippet toolbar(navigation)}
    <PageControls
      {active}
      {navigation}
      controlsClass="settings-controls"
      canSave={controls?.canSave ?? false}
      hasUnsavedChanges={controls?.dirty ?? false}
      hideSave={controls?.hideSave}
      onSave={save}
      saveButtonId="save-policy"
      saveLabel={t("Save Changes")}
      hideTransfer={selected !== "dns"}
      exportLabel={t("Export Config")}
      importLabel={t("Import Config")}
      {onExport}
      {onImport}
      contextAction={controls?.contextAction}
    />
  {/snippet}
  {#if import.meta.env.VITE_KEENETIC}
    <Tabs.Content value="keenetic" class="settings-content">
      <KeeneticPolicyView active={active && selected === "keenetic"} />
    </Tabs.Content>
  {/if}
  <Tabs.Content value="dns" class="settings-content">
    <JournalView active={active && selected === "dns"} />
  </Tabs.Content>
</SettingsTabs>
