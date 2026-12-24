<script lang="ts">
  import KeeneticPolicyView from "#magitrickle/keenetic";
  import { Tabs } from "bits-ui";

  import { t } from "../../../shared/data/locale.svelte";
  import DnsProxyView from "./DnsProxyView.svelte";

  let section = $state(import.meta.env.VITE_KEENETIC ? "keenetic" : "dns");
</script>

{#if import.meta.env.VITE_KEENETIC}
  <Tabs.Root bind:value={section}>
    <Tabs.List class="settings-tabs" aria-label={t("Settings sections")}>
      <Tabs.Trigger value="keenetic">{t("Keenetic")}</Tabs.Trigger>
      <Tabs.Trigger value="dns">{t("DNS interception")}</Tabs.Trigger>
    </Tabs.List>
    <Tabs.Content value="keenetic">
      {#if section === "keenetic"}<KeeneticPolicyView />{/if}
    </Tabs.Content>
    <Tabs.Content value="dns">
      {#if section === "dns"}<DnsProxyView />{/if}
    </Tabs.Content>
  </Tabs.Root>
{:else}
  <DnsProxyView />
{/if}

<style>
  :global(.settings-tabs) {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
    border-bottom: 1px solid var(--bg-light-extra);
  }
  :global(.settings-tabs button) {
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    padding: var(--space-2) var(--space-1);
    color: var(--text-2);
    font: inherit;
    cursor: pointer;
  }
  :global(.settings-tabs button[data-state="active"]) {
    border-bottom-color: var(--accent);
    color: var(--text);
  }
</style>
